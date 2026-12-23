<script lang="ts">
	import type { MergedDueItem } from '$lib/api/today';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { isIgnorableDueItem } from '$lib/due/ignored';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { resolveClassColorVar, transitionNameFromHref } from '$lib/styles/classColors';
	import {
		buildTeacherEmailHref,
		formatDueDate,
		formatGainText,
		formatPointsText,
		safeHttpUrl,
		sortMissingItems
	} from './helpers';

	interface Props {
		items: readonly MergedDueItem[];
		heading?: string;
		onIgnore?: (item: MergedDueItem) => void;
		/** Saved collapse state; when given, the parent owns it. */
		collapsed?: boolean;
		onCollapsedChange?: (collapsed: boolean) => void;
	}

	let {
		items,
		heading = 'Missing and fixable',
		onIgnore,
		collapsed: collapsedProp,
		onCollapsedChange
	}: Props = $props();

	let localCollapsed = $state(false);
	const collapsed = $derived(collapsedProp ?? localCollapsed);

	function toggle() {
		localCollapsed = !collapsed;
		onCollapsedChange?.(localCollapsed);
	}
	const sorted = $derived(sortMissingItems(items));
</script>

{#if sorted.length > 0}
	<section id="missing" class="missing-section" aria-labelledby="missing-fixable-heading">
		<h2 id="missing-fixable-heading" class="section-heading type-title section-title">
			<button
				type="button"
				class="section-toggle"
				aria-expanded={!collapsed}
				aria-controls="missing-fixable-panel"
				onclick={toggle}
			>
				<span class="section-label">{heading}</span>
				<span class="toggle-meta">
					<span class="type-body-sm muted tabular-nums">{sorted.length}</span>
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
			id="missing-fixable-panel"
			class="collapsible-body"
			class:is-collapsed={collapsed}
		>
			<div class="collapsible-inner" inert={collapsed || undefined}>
				<ul class="due-list">
					{#each sorted as item (item.id)}
						{@const dueText = formatDueDate(item.due_at, item.bucket)}
						{@const ptsText = formatPointsText(item.points_possible)}
						{@const gainText = formatGainText(item.estimated_gain_pct)}
						{@const classroomHref = safeHttpUrl(item.classroom_url)}
						{@const ignorable = !!onIgnore && isIgnorableDueItem(item)}
						{@const dotColor = resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
						{@const tName = transitionNameFromHref(item.assignment_href)}
						<li>
							<div class="due-row">
								<span class="class-dot row-dot" style:background-color={dotColor} aria-hidden="true"></span>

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
										{#if item.turned_in_not_entered}
											<span class="badge badge-primary">Turned in, not entered</span>
										{:else}
											<span class="badge badge-error">Missing</span>
										{/if}
									</div>

									<div class="row-meta">
										<span>{item.class_name}</span>
										{#if dueText}
											<span class="meta-item">
												<span aria-hidden="true">·</span>
												<span class="tabular-nums">{dueText}</span>
											</span>
										{/if}
										{#if ptsText}
											<span class="meta-item">
												<span aria-hidden="true">·</span>
												<span class="tabular-nums">{ptsText}</span>
											</span>
										{/if}
										{#if gainText}
											<span class="meta-item">
												<span aria-hidden="true">·</span>
												<span class="gain-wrap">
													<GradeValue value={gainText} ariaLabel="Reveal estimated grade gain" />
												</span>
											</span>
										{/if}
									</div>
								</div>

								{#if item.turned_in_not_entered || classroomHref || ignorable}
									<div class="row-actions">
										{#if item.turned_in_not_entered}
											<a class="row-action" href={buildTeacherEmailHref(item)}>
												Email teacher
											</a>
										{:else if classroomHref}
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
{/if}

<style>
	.missing-section {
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

	.section-title {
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

	.ignore-btn {
		position: relative;
		z-index: 1;
		min-height: 44px;
		padding-inline: var(--space-sm);
		flex-shrink: 0;
		white-space: nowrap;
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

	.gain-wrap {
		position: relative;
		z-index: 1;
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
