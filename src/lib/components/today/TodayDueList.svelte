<script lang="ts">
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import { isIgnorableOverdueSv } from '$lib/due/ignored';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { isAssessmentTitle } from './weekAhead';
	import { formatDueTime, groupDue, type DueItemLike, type TodayGroup } from './helpers';

	type TodayListItem = DueItemLike & {
		assignment_href?: string | null;
		sources?: readonly string[];
		classroom_url?: string | null;
	};

	interface Props {
		items?: readonly TodayListItem[];
		groups?: readonly TodayGroup<TodayListItem>[];
		onIgnore?: (item: TodayListItem) => void;
	}

	let { items = [], groups: groupsOverride, onIgnore }: Props = $props();

	const groups = $derived(groupsOverride ?? groupDue(items));
</script>

{#each groups as group (group.bucket)}
	<section class="group" aria-labelledby="today-{group.bucket}">
		<h2 id="today-{group.bucket}" class="type-label group-title" class:overdue={group.bucket === 'overdue'}>
			{group.label}
		</h2>
		<ul class="rows">
			{#each group.items as item (item.id)}
				{@const dueText = formatDueTime(item.due_at, group.bucket)}
				{@const ignorable =
					!!onIgnore &&
					isIgnorableOverdueSv({
						bucket: group.bucket,
						sources: item.sources ?? [],
						classroom_url: item.classroom_url
					})}
				<li>
					<div class="row">
						<span
							class="dot"
							style:background-color={resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
							aria-hidden="true"
						></span>
						<span class="text">
							<a
								class="type-body title row-link"
								href={item.assignment_href ?? '/classes/due'}
								data-sveltekit-preload-data="hover"
								data-sveltekit-preload-code="viewport"
							>
								{item.title}
							</a>
							<span class="type-body-sm muted class-name">{item.class_name}</span>
						</span>
						{#if isAssessmentTitle(item.title)}
							<span class="badge badge-primary test-badge">Test</span>
						{/if}
						{#if dueText}
							<span class="type-body-sm time">{dueText}</span>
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
				</li>
			{/each}
		</ul>
	</section>
{/each}

<style>
	.group {
		display: flex;
		flex-direction: column;
	}

	.group + .group {
		margin-top: var(--space-md);
	}

	.group-title {
		margin: 0 0 var(--space-xs);
		color: var(--color-on-surface-variant);
	}

	.group-title.overdue {
		color: var(--color-error);
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 52px;
		padding: var(--space-xs) var(--space-xs);
		margin-inline: calc(var(--space-xs) * -1);
		border-bottom: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		color: var(--color-on-surface);
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover {
			background-color: var(--color-surface-container-low);
		}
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

	.ignore-btn {
		position: relative;
		z-index: 1;
		min-height: 44px;
		padding-inline: var(--space-sm);
		flex-shrink: 0;
		white-space: nowrap;
	}

	.dot {
		flex-shrink: 0;
		width: 10px;
		height: 10px;
		border-radius: var(--radius-full);
	}

	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.title,
	.class-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.test-badge {
		flex-shrink: 0;
	}

	.time {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}
</style>
