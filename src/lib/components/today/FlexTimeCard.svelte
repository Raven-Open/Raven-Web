<script lang="ts">
	import type { SourceLoadStatus } from '$lib/api/today';
	import ContextualPrompt from '$lib/components/ContextualPrompt.svelte';
	import { flexTimeView, type FlexTimeLike } from './helpers';

	interface Props {
		flextime: FlexTimeLike;
		mingaStatus?: SourceLoadStatus;
		onRetry?: () => void;
	}

	let { flextime, mingaStatus = 'ok', onRetry }: Props = $props();

	const view = $derived(flexTimeView(flextime));
	const opensAt = $derived(flextime.opens_at ? new Date(flextime.opens_at) : null);
</script>

{#if mingaStatus === 'error'}
	<section class="flex-card" aria-label="FlexTime">
		<p class="type-body headline">Couldn't check FlexTime right now.</p>
		<div class="actions">
			{#if onRetry}
				<button type="button" class="btn btn-secondary btn-sm retry-btn" onclick={onRetry}>
					Try again
				</button>
			{/if}
			{#if flextime.needs_relogin}
				<a class="type-body-sm link" href="/settings/minga">Update Minga login</a>
			{/if}
		</div>
	</section>
{:else if view.showMingaPrompt}
	<ContextualPrompt
		only="minga"
		facts={{
			mingaConnected: false,
			flextime: {
				open: flextime.registration_open,
				opensAt: opensAt && !Number.isNaN(opensAt.getTime()) ? opensAt : null,
				periodUpcoming: !!flextime.next_date
			},
			classroomConnected: null,
			studentVueClasses: 0,
			missingCount: 0
		}}
	/>
{:else if view.kind !== 'unconnected'}
	<section class="flex-card" aria-label="FlexTime">
		<p class="type-body headline">{view.headline}</p>
		{#if view.warning}
			<p class={['type-body-sm', 'warning', view.kind === 'cap_full' && 'warning-error']}>{view.warning}</p>
		{/if}
		{#if view.actions.length}
			<div class="actions">
				{#each view.actions as action (action.label)}
					<a class="type-body-sm link" href={action.href}>{action.label}</a>
				{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.flex-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		padding: var(--space-compact) var(--space-md);
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
	}

	.headline,
	.warning {
		margin: 0;
	}

	.warning {
		color: var(--color-on-surface-variant);
	}

	.warning-error {
		color: var(--color-error);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs) var(--space-md);
	}

	.link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--color-primary);
		font-weight: 600;
		text-decoration: none;
	}

	.link:hover {
		text-decoration: underline;
	}

	.retry-btn {
		min-height: 44px;
	}
</style>
