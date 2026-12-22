<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { disconnectMinga, getMingaStatus, type MingaStatus } from '$lib/api/minga';
	import { errorMessage, goToLogin, redirectIfUnauthorized } from '$lib/auth/guard';
	import { clearAllFlexCaches } from '$lib/flextime/cache';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import ManageCard from '$lib/components/ManageCard.svelte';
	import MingaSignIn from '$lib/components/flextime/MingaSignIn.svelte';
	import { mingaState } from '$lib/settings/connections';
	import '$lib/styles/app.css';

	// Like the Classroom and StudentVUE pages: a full page outside the app sidebar.
	let status = $state<MingaStatus | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	/** The same wording as the Settings list (a quiet 15 days counts as paused here too). */
	const conn = $derived(mingaState(status));

	let confirming = $state(false);
	let disconnecting = $state(false);
	let disconnectError = $state<string | null>(null);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goToLogin();
				return;
			}
			status = await getMingaStatus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
		} finally {
			loading = false;
		}
	}

	onMount(load);

	async function disconnect() {
		disconnecting = true;
		disconnectError = null;
		try {
			await disconnectMinga();
			clearAllFlexCaches();
			status = { connected: false, email: null, needs_relogin: false, inactive_off: false };
			confirming = false;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			disconnectError = errorMessage(err, 'Could not disconnect Minga. Try again.');
		} finally {
			disconnecting = false;
		}
	}
</script>

<svelte:head>
	<title>Minga — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium">
	{#snippet headerRight()}
		<a href="/settings" class="link skip">Back to settings</a>
	{/snippet}

	<h1 class="type-headline page-title">Minga</h1>

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<div class="alert-error" role="alert">{loadError}</div>
		<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
	{:else if status?.connected && status.needs_relogin}
		<MingaSignIn
			initialEmail={status.email ?? authStore.user?.email ?? ''}
			relogin
			inactiveOff={status.inactive_off}
			onConnected={load}
		/>
	{:else if status?.connected}
		<ManageCard name="Minga connection" title={conn.label} detail={status.email} ok={conn.kind === 'connected'}>
			<p class="type-body-sm muted">
				Your Minga password is saved encrypted and used only to sign you up for FlexTime. Disconnect
				Minga, or delete your account in Settings, to remove it.
			</p>
			<div class="actions">
				<a href="/flextime" class="btn btn-primary">Go to FlexTime</a>
				{#if !confirming}
					<button type="button" class="btn btn-danger" onclick={() => (confirming = true)}>Disconnect</button>
				{/if}
			</div>
			{#if confirming}
				<div class="confirm" role="group" aria-labelledby="disconnect-title">
					<h3 id="disconnect-title" class="type-subtitle">Disconnect Minga?</h3>
					<p class="type-body muted">
						Raven deletes your saved Minga login, your default and your pre-registrations, and stops
						signing you up. Classes you’re already signed up for stay that way.
					</p>
					{#if disconnectError}
						<div class="alert-error" role="alert">{disconnectError}</div>
					{/if}
					<div class="actions">
						<button type="button" class="btn btn-danger" onclick={disconnect} disabled={disconnecting}>
							{disconnecting ? 'Disconnecting…' : 'Disconnect Minga'}
						</button>
						<button
							type="button"
							class="btn btn-secondary"
							onclick={() => (confirming = false)}
							disabled={disconnecting}
						>
							Keep connected
						</button>
					</div>
				</div>
			{/if}
		</ManageCard>
	{:else}
		<ManageCard name="Minga connection" title="Not connected" ok={false}>
			<div class="actions">
				<a href="/flextime" class="btn btn-primary">Set up Minga</a>
			</div>
		</ManageCard>
	{/if}
</AuthShell>

<style>
	.page-title {
		align-self: stretch;
	}

	.skip {
		font-size: 14px;
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
		align-self: stretch;
	}

	.confirm h3,
	.confirm p {
		margin: 0;
	}
</style>
