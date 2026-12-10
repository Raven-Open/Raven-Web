<script lang="ts">
	import { onMount } from 'svelte';
	import type { Snippet } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { uiStore } from '$lib/stores/ui.svelte';
	import AppShell from '$lib/components/AppShell.svelte';
	import PairClassesModal from '$lib/components/matching/PairClassesModal.svelte';
	import '$lib/styles/app.css';

	let { children }: { children: Snippet } = $props();

	let ready = $state(false);
	let loadError = $state<string | null>(null);
	let relogging = $state(false);

	async function boot() {
		loadError = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goto('/login', { replaceState: true });
				return;
			}
			ready = true;
		} catch (err) {
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
			return;
		}
		try {
			await studentVueStore.refresh();
			// Automatically pull fresh StudentVUE data when never synced or stale.
			void studentVueStore.autoSyncIfStale();
		} catch (err) {
			await redirectIfUnauthorized(err);
		}
	}

	onMount(() => {
		void boot();
		const onVisible = () => {
			if (document.visibilityState === 'visible' && ready) {
				void studentVueStore.autoSyncIfStale();
			}
		};
		document.addEventListener('visibilitychange', onVisible);
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible' && ready) {
				void studentVueStore.autoSyncIfStale();
			}
		}, 60_000);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			clearInterval(timer);
		};
	});

	// A link inside the modal leaves the page, so the modal goes with it.
	afterNavigate(() => (uiStore.pairOpen = false));

	async function reloginNow() {
		relogging = true;
		try {
			await authStore.logout();
			await goto('/login', { replaceState: true });
		} catch (err) {
			relogging = false;
			loadError = errorMessage(err, 'Could not log out. Try again.');
		}
	}
</script>

{#if ready && authStore.user}
	<AppShell
		lastSyncedAt={studentVueStore.lastSyncedAt}
		syncing={studentVueStore.syncing}
		syncCooling={studentVueStore.cooling}
		coursesLoaded={studentVueStore.loaded}
		needsRelogin={studentVueStore.workerNeedsRelogin}
		{relogging}
		onRelogin={reloginNow}
		onSync={() => void studentVueStore.manualSync()}
	>
		{@render children()}
	</AppShell>
	{#if uiStore.pairOpen}
		<PairClassesModal onClose={() => (uiStore.pairOpen = false)} />
	{/if}
{:else}
	<main id="main-content" class="boot" tabindex="-1">
		{#if loadError}
			<div class="card stack boot-card">
				<div class="alert-error" role="alert">{loadError}</div>
				<div class="boot-actions">
					<button type="button" class="btn btn-primary" onclick={boot}>Try again</button>
					<a href="/welcome" class="btn btn-secondary">Back to welcome</a>
				</div>
			</div>
		{:else}
			<p class="type-body muted" role="status">Loading your account…</p>
		{/if}
	</main>
{/if}

<style>
	.boot {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: var(--page-margin);
	}

	.boot-card {
		max-width: 420px;
	}

	.boot-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.boot:focus {
		outline: none;
	}
</style>
