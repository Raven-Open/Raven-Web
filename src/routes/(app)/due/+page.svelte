<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	onMount(() => {
		void goto('/classes/due' + page.url.search + page.url.hash, { replaceState: true });
	});
</script>
