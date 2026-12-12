<script lang="ts">
	import { onMount } from 'svelte';
	import { getMingaStatus, type MingaStatus } from '$lib/api/minga';
	import SettingsStatus from '$lib/components/SettingsStatus.svelte';

	let status = $state<MingaStatus | null>(null);
	let checked = $state(false);
	/** Connected, but the worker no longer holds the login (refused, restart, or a quiet 15 days). */
	const paused = $derived(status?.connected === true && (status.needs_relogin || status.inactive_off));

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
		<SettingsStatus warn={paused}>
			{#if !checked}
				Checking…
			{:else if paused}
				Sync paused
			{:else if status?.connected}
				Connected
			{:else if status}
				Not connected
			{:else}
				Couldn't check the connection
			{/if}
		</SettingsStatus>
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
