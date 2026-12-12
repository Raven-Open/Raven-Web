<script lang="ts">
	import { onMount } from 'svelte';
	import { getMingaStatus, type MingaStatus } from '$lib/api/minga';

	let status = $state<MingaStatus | null>(null);
	let checked = $state(false);

	// A failed check just leaves the card neutral.
	onMount(async () => {
		try {
			status = await getMingaStatus();
		} catch {
			status = null;
		} finally {
			checked = true;
		}
	});
</script>

<section class="card row" aria-labelledby="minga-h">
	<div class="row-text">
		<h2 id="minga-h" class="type-subtitle">Minga FlexTime</h2>
		<p class="field-hint" role="status">
			{#if !checked}
				Checking…
			{:else if status?.connected}
				{status.email ?? 'Connected'}
			{:else if status}
				Not connected
			{:else}
				Couldn't check the connection
			{/if}
		</p>
	</div>
	{#if status?.connected}
		<a href="/settings/minga" class="btn btn-secondary btn-sm">
			Manage<span class="sr-only"> Minga FlexTime</span>
		</a>
	{:else}
		<a href="/flextime" class="btn btn-secondary btn-sm">
			Set up<span class="sr-only"> Minga FlexTime</span>
		</a>
	{/if}
</section>

<style>
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.row-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
</style>
