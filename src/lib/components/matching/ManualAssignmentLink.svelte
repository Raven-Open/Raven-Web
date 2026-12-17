<script lang="ts">
	import Select from '$lib/components/Select.svelte';

	interface Props {
		candidates: { id: string; label: string; meta?: string | null }[];
		placeholder?: string;
		busy?: boolean;
		/** Should throw on failure so the error is shown here. */
		onLink: (candidateId: string) => Promise<void> | void;
	}

	let { candidates, placeholder = 'Link an assignment…', busy = false, onLink }: Props = $props();

	const uid = $props.id();
	let selected = $state('');
	let pending = $state(false);
	let failure = $state<string | null>(null);

	const working = $derived(busy || pending);
	/** A selection that is no longer offered counts as nothing selected. */
	const valid = $derived(candidates.some((c) => c.id === selected));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!valid || working) return;
		pending = true;
		failure = null;
		try {
			await onLink(selected);
			selected = '';
		} catch (err) {
			failure = err instanceof Error && err.message ? err.message : 'Couldn’t link that. Try again.';
		} finally {
			pending = false;
		}
	}
</script>

{#if candidates.length > 0}
	<form onsubmit={submit}>
		<div class="row">
			<label class="sr-only" for={`${uid}-select`}>{placeholder.replace(/…$/, '')}</label>
			<Select
				id={`${uid}-select`}
				bind:value={selected}
				{placeholder}
				options={candidates.map((c) => ({ value: c.id, label: c.meta ? `${c.label} · ${c.meta}` : c.label }))}
				disabled={working}
				ariaDescribedby={failure ? `${uid}-error` : undefined}
			/>
			<button type="submit" class="btn btn-secondary" disabled={!valid || working}>
				{working ? 'Linking…' : 'Link'}
			</button>
		</div>
		{#if failure}
			<div id={`${uid}-error`} class="alert-error" role="alert">{failure}</div>
		{/if}
	</form>
{/if}

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-sm);
	}
</style>
