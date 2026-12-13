<script lang="ts">
	import type { MergedDueItem } from '$lib/api/today';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';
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
	}

	let { items, heading = 'Missing and fixable' }: Props = $props();

	const sorted = $derived(sortMissingItems(items));
</script>

{#if sorted.length > 0}
	<section id="missing" class="missing-section" aria-labelledby="missing-fixable-heading">
		<div class="section-head">
			<h2 id="missing-fixable-heading" class="type-title section-title">{heading}</h2>
			<span class="type-body-sm muted tabular-nums">{sorted.length}</span>
		</div>

		<ul class="due-list">
			{#each sorted as item (item.id)}
				{@const dueText = formatDueDate(item.due_at, item.bucket)}
				{@const ptsText = formatPointsText(item.points_possible)}
				{@const gainText = formatGainText(item.estimated_gain_pct)}
				{@const classroomHref = safeHttpUrl(item.classroom_url)}
				{@const dotColor = resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
				<li>
					<div class="due-row">
						<span class="class-dot row-dot" style:background-color={dotColor} aria-hidden="true"></span>

						<div class="row-main">
							<div class="row-line-1">
								<a
									class="row-title row-link"
									href={item.assignment_href}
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
									<span aria-hidden="true">·</span>
									<span class="tabular-nums">{dueText}</span>
								{/if}
								{#if ptsText}
									<span aria-hidden="true">·</span>
									<span class="tabular-nums">{ptsText}</span>
								{/if}
								{#if gainText}
									<span aria-hidden="true">·</span>
									<span class="gain-wrap">
										<GradeValue value={gainText} ariaLabel="Reveal estimated grade gain" />
									</span>
								{/if}
							</div>
						</div>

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
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.missing-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.section-title {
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

	.gain-wrap {
		position: relative;
		z-index: 1;
	}

	@media (max-width: 639px) {
		.due-row {
			flex-wrap: wrap;
			align-items: flex-start;
		}

		.row-title {
			font-size: 16px;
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
