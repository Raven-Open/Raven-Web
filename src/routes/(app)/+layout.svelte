<script lang="ts">
	import { onMount } from 'svelte';
	import type { Snippet } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { errorMessage, goToLogin, redirectIfUnauthorized } from '$lib/auth/guard';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { onboardingResumePath } from '$lib/onboarding/resume';
	import AppShell from '$lib/components/AppShell.svelte';
	import PairClassesModal from '$lib/components/matching/PairClassesModal.svelte';
	import '$lib/styles/app.css';

	let { children }: { children: Snippet } = $props();

	let ready = $state(false);
	let loadError = $state<string | null>(null);
	let classroomNeedsSetup = $state(false);

	async function checkClassroom() {
		try {
			const status = await getClassroomStatus();
			classroomNeedsSetup = status.needs_setup === true;
			classroomStore.setStatus(status);
			void classroomStore.autoSyncIfStale();
		} catch {
			// Only decides about the notice and syncing; the Classroom pages report their own errors.
		}
	}

	function autoSync() {
		void studentVueStore.autoSyncIfStale();
		void classroomStore.autoSyncIfStale();
	}

	/** Each source honors its own cooldown, and a paused StudentVUE doesn't hold up Classroom. */
	function syncNow() {
		void studentVueStore.manualSync();
		void classroomStore.manualSync();
	}

	async function boot() {
		loadError = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goToLogin();
				return;
			}
			// Unfinished onboarding picks up where the student left off.
			if (user.onboarding_completed === false) {
				await goto(await onboardingResumePath(), { replaceState: true });
				return;
			}
			// Before any page renders, so each can show what's cached.
			classroomStore.open(user.id);
			ready = true;
		} catch (err) {
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
			return;
		}
		void checkClassroom();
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
			if (document.visibilityState === 'visible' && ready) autoSync();
		};
		document.addEventListener('visibilitychange', onVisible);
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible' && ready) autoSync();
		}, 60_000);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			clearInterval(timer);
		};
	});

	afterNavigate(() => {
		// A link inside the modal leaves the page, so the modal goes with it. Coming from
		// onboarding, it opens instead.
		uiStore.pairOpen = uiStore.pairNext;
		uiStore.pairNext = false;
		// Drop the notice once the student has set Classroom up again.
		if (classroomNeedsSetup) void checkClassroom();
	});
</script>

{#if ready && authStore.user}
	<AppShell
		lastSyncedAt={studentVueStore.lastSyncedAt}
		syncing={studentVueStore.syncing}
		syncCooling={studentVueStore.cooling}
		coursesLoaded={studentVueStore.loaded}
		needsRelogin={studentVueStore.workerNeedsRelogin}
		{classroomNeedsSetup}
		syncResumed={authStore.syncResumed}
		onDismissSyncResumed={() => (authStore.syncResumed = false)}
		onSync={syncNow}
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
