<script lang="ts">
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import type { MergedDueItem } from '$lib/api/today';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Select from '$lib/components/Select.svelte';
	import { isIgnorableDueItem } from '$lib/due/ignored';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { resolveClassColorVar, transitionNameFromHref } from '$lib/styles/classColors';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';
	import {
		dueRowStatusLabel,
		extractClassOptions,
		filterDueItems,
		formatDueDate,
		groupDueByBucket,
		hasMultipleSources,
		safeHttpUrl,
		sourceIndicator,
		type ClassFilterOption,
		type DueSource
	} from './helpers';

	interface Props {
		items: readonly MergedDueItem[];
		emptyMessage?: string;
		showFilters?: boolean;
		onIgnore?: (item: MergedDueItem) => void;
		/** Saved collapse flags by bucket; when given, the parent owns them. */
		collapsed?: Record<string, boolean>;
		onCollapsedChange?: (bucket: string, collapsed: boolean) => void;
		/** Controlled class filter value; when omitted, internal state is used. */
		classFilter?: string;
		onClassFilterChange?: (courseId: string) => void;
		/** Controlled source filter value; when omitted, internal state is used. */
		sourceFilter?: 'all' | DueSource;
		onSourceFilterChange?: (source: 'all' | DueSource) => void;
		/** Optional override for class filter options (e.g. include classes only in missing/ignored). */
		classOptionsOverride?: readonly ClassFilterOption[];
	}

	let {
		items,
		emptyMessage = 'Nothing due.',
		showFilters = true,
		onIgnore,
		collapsed: collapsedProp,
		onCollapsedChange,
		classFilter: classFilterProp,
		onClassFilterChange,
		sourceFilter: sourceFilterProp,
		onSourceFilterChange,
		classOptionsOverride
	}: Props = $props();

	let localClassFilter = $state('all');
	const activeClassFilter = $derived(classFilterProp ?? localClassFilter);
	let localSourceFilter = $state<'all' | DueSource>('all');
	const activeSourceFilter = $derived(sourceFilterProp ?? localSourceFilter);
	let localCollapsed = $state<Record<string, boolean>>({});
	const collapsedBuckets = $derived(collapsedProp ?? localCollapsed);

	function setClassFilter(next: string) {
		localClassFilter = next;
		onClassFilterChange?.(next);
	}

	function setSourceFilter(next: 'all' | DueSource) {
		localSourceFilter = next;
		onSourceFilterChange?.(next);
	}

	function toggleBucket(bucket: string) {
		const next = !collapsedBuckets[bucket];
		localCollapsed = { ...localCollapsed, [bucket]: next };
		onCollapsedChange?.(bucket, next);
	}

	const classOptions = $derived(classOptionsOverride ?? extractClassOptions(items));
	const multiSource = $derived(hasMultipleSources(items));
	const showToolbar = $derived(showFilters && (classOptions.length > 1 || multiSource));

	let nowMs = $state(Date.now());

	onMount(() => {
		const updateNow = () => {
			nowMs = Date.now();
		};
		const intervalId = window.setInterval(updateNow, 60_000);
		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') updateNow();
		};
		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});

	const filtered = $derived(filterDueItems(items, activeClassFilter, activeSourceFilter));
	const groups = $derived(groupDueByBucket(filtered, nowMs));
	const hasActiveFilter = $derived(activeClassFilter !== 'all' || activeSourceFilter !== 'all');

	function clearFilters() {
		setClassFilter('all');
		setSourceFilter('all');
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
						<Select
							id="due-class-filter"
							class="filter-select"
							value={activeClassFilter}
							options={[
								{ value: 'all', label: 'All classes' },
								...classOptions.map((option) => ({ value: option.course_id, label: option.class_name }))
							]}
							onchange={(v) => setClassFilter(v)}
						/>
					</div>
				{/if}

				{#if multiSource}
					<div class="segmented" role="group" aria-label="Filter by source">
						<button
							type="button"
							aria-pressed={activeSourceFilter === 'all'}
							onclick={() => setSourceFilter('all')}
						>
							All
						</button>
						<button
							type="button"
							aria-pressed={activeSourceFilter === 'gc'}
							onclick={() => setSourceFilter('gc')}
						>
							Classroom
						</button>
						<button
							type="button"
							aria-pressed={activeSourceFilter === 'sv'}
							onclick={() => setSourceFilter('sv')}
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
					{@const collapsed = !!collapsedBuckets[group.bucket]}
					<section
						class="bucket"
						aria-labelledby={`due-bucket-${group.bucket}`}
						animate:flip={{ duration: flipDuration(220) }}
						in:fade={{ duration: fadeDuration(160) }}
					>
						<h2 id={`due-bucket-${group.bucket}`} class="section-heading type-title bucket-title">
							<button
								type="button"
								class="section-toggle"
								aria-expanded={!collapsed}
								aria-controls={`due-bucket-panel-${group.bucket}`}
								onclick={() => toggleBucket(group.bucket)}
							>
								<span class="section-label">{group.label}</span>
								<span class="toggle-meta">
									<span class="type-body-sm muted tabular-nums">{group.items.length}</span>
									<svg
										class="chevron"
										class:is-collapsed={collapsed}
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
							id={`due-bucket-panel-${group.bucket}`}
							class="collapsible-body"
							class:is-collapsed={collapsed}
						>
							<div class="collapsible-inner" inert={collapsed || undefined}>
								<ul class="due-list">
									{#each group.items as item (item.id)}
										{@const dueText = formatDueDate(item.due_at, group.bucket, new Date(nowMs))}
										{@const srcText = sourceIndicator(item.sources, multiSource)}
										{@const status = dueRowStatusLabel(item)}
										{@const classroomHref = safeHttpUrl(item.classroom_url)}
										{@const ignorable = !!onIgnore && isIgnorableDueItem(item)}
										{@const dotColor = resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
										{@const tName = transitionNameFromHref(item.assignment_href)}
										<li
											animate:flip={{ duration: flipDuration(220) }}
											in:fade={{ duration: fadeDuration(160) }}
										>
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
															style:view-transition-name={tName && uiStore.activeTitleTransition === tName ? tName : undefined}
															onpointerdown={() => {
																if (tName) uiStore.armTitleTransition(tName);
															}}
															onclick={() => {
																if (tName) uiStore.armTitleTransition(tName);
															}}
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
															<span class="meta-item">
																<span aria-hidden="true">·</span>
																<span
																	class={[
																		'tabular-nums',
																		item.bucket === 'overdue' && 'overdue-text'
																	]}
																>
																	{dueText}
																</span>
															</span>
														{/if}
														{#if srcText}
															<span class="meta-item">
																<span aria-hidden="true">·</span>
																<span>{srcText}</span>
															</span>
														{/if}
													</div>
												</div>

												{#if classroomHref || ignorable}
													<div class="row-actions">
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
														{#if ignorable}
															<button
																type="button"
																class="btn btn-ghost btn-sm ignore-btn"
																aria-label={`Ignore ${item.title}`}
																onclick={() => onIgnore?.(item)}
															>
																Ignore
															</button>
														{/if}
													</div>
												{/if}
											</div>
										</li>
									{/each}
								</ul>
							</div>
						</div>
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

	.filter-field :global(.filter-select) {
		min-height: 44px;
	}

	@media (min-width: 768px) {
		.filter-field :global(.filter-select) {
			--select-height: 38px;
			min-height: 38px;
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

	.bucket-title {
		margin: 0;
		text-wrap: balance;
	}

	.section-label {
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

	.meta-item {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		white-space: nowrap;
	}

	.overdue-text {
		color: var(--color-error);
		font-weight: 600;
	}

	.row-actions {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex-shrink: 0;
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

	.ignore-btn {
		position: relative;
		z-index: 1;
		min-height: 44px;
		padding-inline: var(--space-sm);
		flex-shrink: 0;
		white-space: nowrap;
	}

	.ext-icon {
		display: block;
		flex-shrink: 0;
	}

	@media (max-width: 639px) {
		.due-row {
			flex-wrap: wrap;
			align-items: flex-start;
			row-gap: var(--space-xs);
		}

		.row-dot {
			margin-top: 7px;
		}

		.row-main {
			flex: 1 1 calc(100% - 8px - var(--space-compact));
		}

		.row-title {
			font-size: 16px;
		}

		.filter-field {
			flex: 1 1 100%;
		}

		.row-actions {
			flex: 1 1 100%;
			flex-wrap: wrap;
			padding-left: calc(8px + var(--space-compact));
			margin-left: 0;
		}

		.row-action {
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
