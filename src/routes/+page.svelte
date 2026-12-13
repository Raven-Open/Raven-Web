<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import { rootDestination } from '$lib/auth/guard';
	import { readLastUser } from '$lib/auth/lastUser';
	import AuthShell from '$lib/components/AuthShell.svelte';

	/** Set only when nothing is known about this device and the server can't be reached. */
	let errorMessage = $state<string | null>(null);

	async function checkSession() {
		errorMessage = null;
		// A returning student goes straight in; the app confirms the session in the background.
		const known = rootDestination(readLastUser());
		if (known) {
			await goto(known, { replaceState: true });
			return;
		}
		try {
			const user = await authStore.refreshMe();
			await goto(user ? '/classes' : '/welcome', { replaceState: true });
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Unable to reach the Raven server.';
		}
	}

	onMount(() => {
		void checkSession();
	});
</script>

<svelte:head>
	<title>Raven</title>
</svelte:head>

<AuthShell>
	{#if errorMessage}
		<div class="card status-card">
			<div class="alert-error" role="alert">{errorMessage}</div>
			<div class="actions">
				<button type="button" class="btn btn-primary" onclick={checkSession}>Try again</button>
				<a href="/welcome" class="btn btn-secondary">Go to welcome</a>
			</div>
		</div>
	{/if}
</AuthShell>

<style>
	.status-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
