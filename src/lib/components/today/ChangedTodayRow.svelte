<script lang="ts">
	import { isGradeChangeItem, type NotificationItem } from '$lib/api/notifications';
	import {
		formatChangedTodaySummary,
		groupGradeChangesByCourse,
		recentGradeChanges
	} from '$lib/notifications/helpers';
	import { notificationsStore } from '$lib/stores/notifications.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';

	interface Props {
		items?: readonly NotificationItem[];
		nowMs?: number;
	}

	let { items = notificationsStore.items, nowMs = Date.now() }: Props = $props();

	const recent = $derived(
		groupGradeChangesByCourse(recentGradeChanges(items.filter(isGradeChangeItem), nowMs, 48))
	);
</script>

{#if recent.length > 0}
	<section class="changed-section" aria-labelledby="changed-today-heading">
		<h2 id="changed-today-heading" class="changed-heading">Changed</h2>
		<ul class="changed-list">
			{#each recent as item (item.key)}
				{@const dotColor = resolveClassColorVar(
					item.course_id ?? item.course_gu,
					item.class_name,
					privacyStore.classColors
				)}
				{@const summary = formatChangedTodaySummary(item, nowMs)}
				<li>
					{#if item.course_id}
						<a
							class="changed-row"
							href={`/classes/${encodeURIComponent(item.course_id)}`}
							data-sveltekit-preload-data="hover"
						>
							<span class="dot" style:background-color={dotColor} aria-hidden="true"></span>
							<span class="summary tabular-nums">{summary}</span>
						</a>
					{:else}
						<div class="changed-row">
							<span class="dot" style:background-color={dotColor} aria-hidden="true"></span>
							<span class="summary tabular-nums">{summary}</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.changed-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.changed-heading {
		margin: 0;
		font-family: var(--font-display);
		font-size: 18px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--color-on-surface);
	}

	.changed-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		overflow: hidden;
	}

	.changed-list > li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.changed-row {
		display: flex;
		align-items: center;
		gap: var(--space-compact);
		min-height: 48px;
		padding: var(--space-compact) var(--space-md);
		color: var(--color-on-surface);
		text-decoration: none;
		font-size: 14px;
		line-height: 1.4;
	}

	a.changed-row:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		a.changed-row:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.dot {
		flex-shrink: 0;
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
	}

	.summary {
		min-width: 0;
		overflow-wrap: anywhere;
	}
</style>
