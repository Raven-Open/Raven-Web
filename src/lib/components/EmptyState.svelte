<script lang="ts">
	interface Props {
		message: string;
		detail?: string;
		actionLabel?: string;
		actionHref?: string;
		onAction?: () => void;
		offline?: boolean;
	}

	let { message, detail, actionLabel, actionHref, onAction, offline = false }: Props = $props();
</script>

<section class={['empty-state', offline && 'offline']}>
	<p class="type-body message">{message}</p>
	{#if detail}
		<p class="type-body-sm muted detail">{detail}</p>
	{/if}
	{#if actionLabel && actionHref}
		<a href={actionHref} class="btn btn-secondary action">{actionLabel}</a>
	{:else if actionLabel && onAction}
		<button type="button" class="btn btn-secondary action" onclick={onAction}>{actionLabel}</button>
	{/if}
</section>

<style>
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-xs);
		padding: var(--space-md) 0;
	}

	.empty-state.offline .message {
		color: var(--color-on-surface-variant);
	}

	.message,
	.detail {
		margin: 0;
	}

	.action {
		margin-top: var(--space-xs);
	}
</style>
