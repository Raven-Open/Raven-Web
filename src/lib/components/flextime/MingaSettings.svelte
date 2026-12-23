<script lang="ts">
	import { onMount } from 'svelte';
	import { getMingaStatus, type MingaStatus } from '$lib/api/minga';
	import SettingsStatus from '$lib/components/SettingsStatus.svelte';
	import { mingaState } from '$lib/settings/connections';

	/** Reports the status once it's known (`null` when it couldn't be fetched), for the page's notifications hint. */
	let { onStatus }: { onStatus?: (status: MingaStatus | null) => void } = $props();

	let status = $state<MingaStatus | null>(null);
	let checked = $state(false);
	const conn = $derived(mingaState(status));

	// A failed check just leaves the card neutral.
	onMount(async () => {
		try {
			status = await getMingaStatus();
		} catch {
			status = null;
		} finally {
			checked = true;
			onStatus?.(status);
		}
	});
</script>

<section class="card row" aria-labelledby="minga-h">
	<div class="row-text">
		<h3 id="minga-h" class="type-subtitle">Minga FlexTime</h3>
		<SettingsStatus warn={checked && conn.warn}>{checked ? conn.label : 'Checking…'}</SettingsStatus>
		{#if status?.connected && status.email}
			<p class="field-hint account">{status.email}</p>
		{/if}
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

	.account {
		margin: 0;
	}
</style>
