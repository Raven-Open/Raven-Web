<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { errorMessage, goToLogin } from '$lib/auth/guard';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import ClassroomSetup from '$lib/components/classroom/ClassroomSetup.svelte';
	import '$lib/styles/app.css';

	// The same full page as onboarding, but outside the app sidebar (no onboarding stepper).
	// It lives outside the (app) layout, so it signs the student in and opens their cache itself.
	let ready = $state(false);
	let loadError = $state<string | null>(null);

	async function load() {
		loadError = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) {
				await goToLogin();
				return;
			}
			classroomStore.open(user.id);
			ready = true;
		} catch (err) {
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
		}
	}

	onMount(load);
</script>

<svelte:head>
	<title>Google Classroom — Raven</title>
</svelte:head>

<AuthShell maxWidth="wide">
	{#snippet headerRight()}
		<a href="/settings" class="link skip">Back to settings</a>
	{/snippet}

	<h1 class="sr-only">Set up Google Classroom</h1>

	{#if loadError}
		<div class="alert-error" role="alert">{loadError}</div>
		<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
	{:else if ready}
		<div class="setup">
			<ClassroomSetup restart={page.url.searchParams.has('restart')} />
		</div>
	{/if}
</AuthShell>

<style>
	.skip {
		font-size: 14px;
		font-weight: 600;
	}

	.setup {
		width: 100%;
		display: flex;
		justify-content: center;
	}
</style>
