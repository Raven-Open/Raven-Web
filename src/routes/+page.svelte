<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let errorMessage = $state<string | null>(null);
	let checking = $state(true);

	async function checkSession() {
		checking = true;
		errorMessage = null;
		try {
			const user = await authStore.refreshMe();
			if (user) {
				await goto('/classes', { replaceState: true });
			} else {
				await goto('/welcome', { replaceState: true });
			}
		} catch (err) {
			errorMessage =
				err instanceof Error ? err.message : 'Unable to reach the Raven server.';
			checking = false;
		}
	}

	onMount(() => {
		checkSession();
	});
</script>

<svelte:head>
	<title>Raven</title>
</svelte:head>

<AuthShell title="Raven" subtitle="Checking your session...">
	<div class="card status-card">
		{#if checking}
			<p class="type-body" role="status" aria-live="polite">Loading your account...</p>
		{:else if errorMessage}
			<div class="alert-error" role="alert">{errorMessage}</div>
			<div class="actions">
				<button type="button" class="btn btn-primary" onclick={checkSession}>Try again</button>
				<a href="/welcome" class="btn btn-secondary">Continue to welcome</a>
			</div>
		{/if}
	</div>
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
