<script lang="ts">
	import { privacyStore } from '$lib/stores/privacy.svelte';

	/**
	 * Header toggle shown when "Blur grades" is on, letting the student reveal
	 * every blurred grade on the current screen with one press (DESIGN.md §9).
	 */
	let {
		revealed = $bindable(false),
		class: className = '',
		size = 'default'
	}: {
		revealed?: boolean;
		class?: string;
		size?: 'default' | 'sm';
	} = $props();
</script>

{#if privacyStore.blurGrades}
	<button
		type="button"
		class={['btn btn-secondary reveal-all-btn', size === 'sm' && 'btn-sm', className].filter(Boolean).join(' ')}
		aria-pressed={revealed}
		onclick={() => (revealed = !revealed)}
	>
		Show grades
	</button>
{/if}

<style>
	@media (pointer: coarse) {
		.reveal-all-btn {
			min-height: 44px;
		}
	}
</style>
