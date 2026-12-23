<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { errorMessage, redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { getDistricts } from '$lib/api/auth';
	import { getStudentVueCredentials, type StudentVueCredentialInfo } from '$lib/api/studentvue';
	import { requireStudent } from '$lib/onboarding/session';
	import { leaveIfOnboarded, restarting } from '$lib/onboarding/guard';
	import { finishIfConnected } from '$lib/onboarding/resume';
	import { stepLabel } from '$lib/onboarding/helpers';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import OnboardingSteps from '$lib/components/onboarding/OnboardingSteps.svelte';
	import '$lib/styles/app.css';

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let loadDetail = $state<string | null>(null);
	let info = $state<StudentVueCredentialInfo | null>(null);
	let districtName = $state<string | null>(null);

	const classCount = $derived(studentVueStore.courses.filter((c) => c.source === 'sv').length);

	async function load() {
		loading = true;
		loadError = null;
		loadDetail = null;
		try {
			const user = await requireStudent();
			if (!user || (await leaveIfOnboarded(user))) return;
			const [credentials, districts] = await Promise.all([
				getStudentVueCredentials(),
				getDistricts().catch(() => null),
				studentVueStore.refresh().catch(() => {})
			]);
			info = credentials;
			// Nothing else is mandatory: with StudentVUE connected the student goes to their grades.
			// Only a dev `?restart` stays to walk the optional steps.
			if (!restarting()) {
				const next = await finishIfConnected(credentials.connected);
				if (next) {
					await goto(next, { replaceState: true });
					return;
				}
			}
			districtName = districts?.districts.find((d) => d.id === credentials.district_id)?.name ?? null;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = "Couldn't load your StudentVUE connection.";
			const detail = userError(err, '');
			loadDetail = detail ? detail : null;
		} finally {
			loading = false;
		}
	}

	onMount(load);
</script>

<svelte:head>
	<title>StudentVUE — Raven</title>
</svelte:head>

<AuthShell maxWidth="wide" footer="StudentVUE" footerStep={stepLabel('studentvue')}>
	<OnboardingSteps current="studentvue" studentvueConnected={info?.connected === true} />

	<h1 class="sr-only">StudentVUE</h1>

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<section class="card main-card">
			<div class="alert-error" role="alert">
				{loadError}
				{#if loadDetail}<span class="error-detail">{loadDetail}</span>{/if}
			</div>
			<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
		</section>
	{:else}
		<div class="layout">
			<section class="card main-card" aria-labelledby="sv-h">
				<div class="head">
					{#if info?.connected}
						<span class="check" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
								<path d="m5 12 5 5 9-10" />
							</svg>
						</span>
					{/if}
					<div>
						<h2 id="sv-h" class="type-headline">
							{info?.connected ? 'StudentVUE is connected' : 'StudentVUE isn’t connected'}
						</h2>
						<p class="type-body muted">
							{#if info?.connected}
								Raven checked your account with StudentVUE when you signed up.
							{:else}
								Raven needs your StudentVUE login before it can show your grades.
							{/if}
						</p>
					</div>
				</div>

				{#if info?.connected}
					<dl class="rows">
						{#if districtName}
							<div>
								<dt>District</dt>
								<dd>{districtName}</dd>
							</div>
						{/if}
						{#if info.username}
							<div>
								<dt>Username</dt>
								<dd>{info.username}</dd>
							</div>
						{/if}
						<div>
							<dt>Classes found</dt>
							<dd class="tabular-nums count">{classCount}</dd>
						</div>
					</dl>
					<a href="/onboarding/classroom" class="btn btn-primary">Continue</a>
				{:else}
					<div class="actions">
						<button type="button" class="btn btn-primary" onclick={load}>Check again</button>
						<a href="/help/studentvue-password?from=onboarding" class="btn btn-secondary">Set a StudentVUE password</a>
					</div>
				{/if}
			</section>

			<aside class="card side" aria-labelledby="sv-safe-h">
				<h2 id="sv-safe-h" class="type-title">How Raven keeps this login safe</h2>
				<ul>
					<li>Saved encrypted, separate from your Raven password.</li>
					<li>Only unlocked in memory while syncing.</li>
					<li>Used only to sync your grades and attendance, which are encrypted too.</li>
					<li>Update the password or delete your account in Settings any time.</li>
				</ul>
			</aside>
		</div>
	{/if}
</AuthShell>

<style>
	.layout {
		width: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
		align-items: start;
	}

	@media (min-width: 880px) {
		.layout {
			grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		}
	}

	.main-card,
	.side {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-lg);
	}

	.head {
		display: flex;
		align-items: flex-start;
		gap: var(--space-md);
	}

	.head h2,
	.head p,
	.side h2 {
		margin: 0;
	}

	.head p {
		margin-top: 4px;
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
		margin: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.rows > div {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 4px var(--space-md);
		padding: 12px 14px;
	}

	.rows > div + div {
		border-top: 1px solid var(--color-outline-variant);
	}

	dt {
		font-size: 13px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	dd {
		margin: 0;
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.count {
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.error-detail {
		display: block;
		margin-top: 4px;
	}

	.side ul {
		margin: 0;
		padding-left: 18px;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		font-size: 13px;
		line-height: 19px;
		color: var(--color-on-surface-variant);
	}
</style>
