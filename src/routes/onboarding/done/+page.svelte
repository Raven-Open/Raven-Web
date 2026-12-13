<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { completeOnboarding } from '$lib/api/auth';
	import { clearRestart } from '$lib/onboarding/guard';
	import { ApiError } from '$lib/api/client';
	import { redirectIfUnauthorized } from '$lib/auth/guard';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { getMingaStatus } from '$lib/api/minga';
	import { getStudentVueCredentials } from '$lib/api/studentvue';
	import { doneRows, type IntegrationState } from '$lib/onboarding/helpers';
	import { requireStudent, startFirstGrades, unreachableMessage } from '$lib/onboarding/session';
	import { authStore } from '$lib/stores/auth.svelte';
	import { loadPush } from '$lib/push/subscription';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import OnboardingSteps from '$lib/components/onboarding/OnboardingSteps.svelte';
	import '$lib/styles/app.css';

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let integrations = $state<IntegrationState | null>(null);
	let completedSent = false;
	/** Going on waits for this, so the app never sends a finished student back into onboarding. */
	let completing: Promise<unknown> = Promise.resolve();

	const rows = $derived(integrations ? doneRows(integrations) : []);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const user = await requireStudent();
			if (!user) return;
			if (!completedSent) {
				completedSent = true;
				completing = completeOnboarding().catch(() => {});
				clearRestart();
				// The grades load while the summary is read.
				startFirstGrades(user.id, authStore.persistent);
			}
			// Each one is checked alone, so one that can't be asked about shows as not set up.
			const check = (ask: Promise<boolean>) =>
				ask.catch((err) => {
					if (err instanceof ApiError && err.status === 401) throw err;
					return false;
				});
			const [studentvue, classroom, minga, notifications] = await Promise.all([
				check(getStudentVueCredentials().then((c) => c.connected)),
				check(getClassroomStatus().then((c) => c.connected)),
				check(getMingaStatus().then((m) => m.connected)),
				check(loadPush().then((p) => p.state === 'on'))
			]);
			integrations = { studentvue, classroom, minga, notifications };
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = unreachableMessage(err);
		} finally {
			loading = false;
		}
	}

	async function goToClasses(event: MouseEvent) {
		event.preventDefault();
		await completing;
		await goto('/classes');
	}

	onMount(load);
</script>

<svelte:head>
	<title>You’re set up — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium" footer="Done">
	<OnboardingSteps current="done" />

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<section class="card panel">
			<div class="alert-error" role="alert">{loadError}</div>
			<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
		</section>
	{:else}
		<section class="card panel" aria-labelledby="done-h">
			<header class="head">
				<span class="check" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="m5 12 5 5 9-10" />
					</svg>
				</span>
				<h1 id="done-h" class="type-headline">You’re set up.</h1>
				<p class="type-body-sm muted">Anything skipped can be connected in Settings.</p>
			</header>

			<ul class="rows">
				{#each rows as row (row.key)}
					<li>
						<div class="text">
							<span class="name">{row.name}</span>
							<p class="field-hint">{row.text}</p>
						</div>
						<span class={['mark', row.ok ? 'ok' : 'no']} role="img" aria-label={`${row.name}: ${row.ok ? 'done' : 'not done'}`}>
							<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
								{#if row.ok}
									<path d="m5 12 5 5 9-10" />
								{:else}
									<path d="M6 6l12 12M18 6 6 18" />
								{/if}
							</svg>
						</span>
					</li>
				{/each}
			</ul>

			<div class="actions">
				<a href="/classes" class="btn btn-primary" onclick={goToClasses}>Go to my classes</a>
				<p class="field-hint">
					Raven stops syncing if you don’t open it for 15 days. Opening Raven turns it back on.
				</p>
			</div>
		</section>
	{/if}
</AuthShell>

<style>
	.panel {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-lg);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.head h1,
	.panel p {
		margin: 0;
	}

	.check {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 48px;
		min-height: 48px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		color: var(--color-primary);
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.rows li {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-md);
		padding: 12px 14px;
	}

	.rows li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.name {
		font-size: 14px;
		font-weight: 600;
	}

	.mark {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-full);
	}

	.mark.ok {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.mark.no {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface-variant);
	}

	.actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
	}
</style>
