<script lang="ts">
	import { tick } from 'svelte';
	import type { AssignmentSuggestionDto } from '$lib/api/matching';
	import Modal from '$lib/components/Modal.svelte';
	import AssignmentSuggestionsBar from './AssignmentSuggestionsBar.svelte';

	interface Props {
		suggestions: AssignmentSuggestionDto[];
		/** Should drop the suggestion from `suggestions` on success, and throw on failure. */
		onConfirm: (s: AssignmentSuggestionDto) => Promise<void> | void;
		onReject: (s: AssignmentSuggestionDto) => Promise<void> | void;
		context?: 'sv' | 'gc';
		/** Element id to focus once the last suggestion is dealt with (the button is gone). */
		focusAfter: string;
	}

	let { suggestions, onConfirm, onReject, context = 'sv', focusAfter }: Props = $props();

	let open = $state(false);

	async function resolve(action: Props['onConfirm'], s: AssignmentSuggestionDto) {
		await action(s);
		await tick();
		if (suggestions.length > 0) return;
		open = false;
		await tick();
		document.getElementById(focusAfter)?.focus();
	}
</script>

{#if suggestions.length > 0}
	<button type="button" class="btn btn-primary suggest-btn" aria-haspopup="dialog" onclick={() => (open = true)}>
		Review {suggestions.length === 1 ? '1 match' : `${suggestions.length} matches`}
	</button>
{/if}

{#if open}
	<Modal title="Match assignments" onClose={() => (open = false)}>
		<AssignmentSuggestionsBar
			{context}
			{suggestions}
			onConfirm={(s) => resolve(onConfirm, s)}
			onReject={(s) => resolve(onReject, s)}
		/>
	</Modal>
{/if}

<style>
	.suggest-btn {
		min-height: 40px;
		white-space: nowrap;
	}
</style>
