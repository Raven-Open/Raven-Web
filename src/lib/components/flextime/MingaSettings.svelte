<script lang="ts">
	import { onMount } from 'svelte';
	import { disconnectMinga, getMingaStatus, type MingaStatus } from '$lib/api/minga';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import Modal from '$lib/components/Modal.svelte';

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

	let disconnectOpen = $state(false);
	let disconnecting = $state(false);
	let disconnectError = $state<string | null>(null);

	function closeDisconnect() {
		if (disconnecting) return;
		disconnectOpen = false;
		disconnectError = null;
	}

	async function disconnect() {
		disconnecting = true;
		disconnectError = null;
		try {
			await disconnectMinga();
			disconnectOpen = false;
			status = { connected: false, email: null, needs_relogin: false, inactive_off: false };
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			disconnectError = errorMessage(err, 'Could not disconnect Minga. Try again.');
		} finally {
			disconnecting = false;
		}
	}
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
		<button type="button" class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={() => (disconnectOpen = true)}>
			Disconnect<span class="sr-only"> Minga</span>
		</button>
	{:else}
		<a href="/flextime" class="btn btn-secondary btn-sm">
			Set up<span class="sr-only"> Minga FlexTime</span>
		</a>
	{/if}

	<!-- Inside the card: Settings gives its direct children a margin that would un-center the dialog. -->
	{#if disconnectOpen}
		<Modal title="Disconnect Minga?" width="narrow" onClose={closeDisconnect}>
			<div class="stack">
				<p class="type-body">
					Raven deletes your saved Minga login, your default and your pre-registrations, and stops signing
					you up. Classes you’re already signed up for stay that way.
				</p>
				{#if disconnectError}
					<div class="alert-error" role="alert">{disconnectError}</div>
				{/if}
			</div>
			{#snippet footer()}
				<button type="button" class="btn btn-secondary" disabled={disconnecting} onclick={closeDisconnect}>Cancel</button>
				<button type="button" class="btn btn-danger" disabled={disconnecting} onclick={disconnect}>
					{disconnecting ? 'Disconnecting…' : 'Disconnect'}
				</button>
			{/snippet}
		</Modal>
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

	.type-body {
		margin: 0;
	}
</style>
