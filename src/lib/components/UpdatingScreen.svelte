<script lang="ts">
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import RavenMark from './RavenMark.svelte';
</script>

<!-- Full-screen with no controls: the page reloads in a moment. One opacity fade, no looping motion (DESIGN §7). -->
<div class="updating" role="status" in:fade={{ duration: prefersReducedMotion.current ? 0 : 200 }}>
	<RavenMark size={48} />
	<p class="title">Updating Raven</p>
</div>

<style>
	.updating {
		position: fixed;
		inset: 0;
		z-index: 1000;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-md);
		padding: var(--space-lg);
		background-color: var(--color-background);
		color: var(--color-on-surface);
	}

	.title {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.25;
	}
</style>
