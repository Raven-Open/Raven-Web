<script lang="ts">
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { formatDueTime, groupDue, type DueItemLike } from './helpers';

	interface Props {
		items: (DueItemLike & { assignment_href?: string | null })[];
	}

	let { items }: Props = $props();

	const groups = $derived(groupDue(items));
</script>

{#each groups as group (group.bucket)}
	<section class="group" aria-labelledby="today-{group.bucket}">
		<h2 id="today-{group.bucket}" class="type-label group-title" class:overdue={group.bucket === 'overdue'}>
			{group.label}
		</h2>
		<ul class="rows">
			{#each group.items as item (item.id)}
				<li>
					<a
						class="row"
						href={item.assignment_href ?? '/due'}
						data-sveltekit-preload-data="hover"
						data-sveltekit-preload-code="viewport"
					>
						<span
							class="dot"
							style:background-color={resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
							aria-hidden="true"
						></span>
						<span class="text">
							<span class="type-body title">{item.title}</span>
							<span class="type-body-sm muted class-name">{item.class_name}</span>
						</span>
						<span class="type-body-sm time">{formatDueTime(item.due_at, item.bucket)}</span>
					</a>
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
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 52px;
		padding: var(--space-xs) 0;
		border-bottom: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	.row:hover {
		background-color: var(--color-surface-container-low);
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

	.time {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}
</style>
