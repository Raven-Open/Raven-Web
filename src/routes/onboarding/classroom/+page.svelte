<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { authStore } from '$lib/stores/auth.svelte';
	import { errorMessage, goToLogin } from '$lib/auth/guard';
	import { leaveIfOnboarded, restarting } from '$lib/onboarding/guard';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import ClassroomSetup from '$lib/components/classroom/ClassroomSetup.svelte';
	import OnboardingSteps from '$lib/components/onboarding/OnboardingSteps.svelte';
	import '$lib/styles/app.css';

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
			if (await leaveIfOnboarded(user)) return;
			ready = true;
		} catch (err) {
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
		}
	}

	onMount(load);
</script>

<svelte:head>
	<title>Connect Google Classroom — Raven</title>
</svelte:head>

<AuthShell maxWidth="wide" footer="Connect Google Classroom" footerStep="Step 2 of 5">
	{#snippet headerRight()}
		<a href="/onboarding/minga" class="link skip">Skip for now</a>
	{/snippet}

	<OnboardingSteps current={2} />
	<h1 class="sr-only">Connect Google Classroom</h1>

	{#if loadError}
		<div class="alert-error" role="alert">{loadError}</div>
		<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
	{:else if ready}
		<div class="setup">
			<ClassroomSetup onboarding restart={page.url.searchParams.has('restart') || restarting()} />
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
