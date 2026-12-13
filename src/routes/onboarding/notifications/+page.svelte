<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { enablePush, loadPush, type PushState } from '$lib/push/subscription';
	import { requireStudent } from '$lib/onboarding/session';
	import { leaveIfOnboarded } from '$lib/onboarding/guard';
	import { stepLabel } from '$lib/onboarding/helpers';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import OnboardingSteps from '$lib/components/onboarding/OnboardingSteps.svelte';
	import '$lib/styles/app.css';

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let push = $state<PushState | null>(null);
	let publicKey = '';
	let busy = $state(false);
	let error = $state<string | null>(null);

	const reasons = [
		'A grade was posted',
		'FlexTime registration opened, and what Raven signed you up for',
		'Your first FlexTime choice was full',
		'Syncing paused and needs your attention'
	];

	const help: Partial<Record<PushState, string>> = {
		unsupported: 'This browser doesn’t support notifications.',
		denied: 'Notifications are blocked. Allow them for Raven in your browser’s site settings, then reload.',
		'needs-install':
			'On iPhone or iPad, add Raven to your Home Screen first (tap Share, then Add to Home Screen) and open it from there.'
	};

	async function load() {
		loading = true;
		loadError = null;
		try {
			const user = await requireStudent();
			if (!user || (await leaveIfOnboarded(user))) return;
			try {
				({ state: push, publicKey } = await loadPush());
			} catch {
				// Optional step: if the server can't be asked, it can still be skipped.
				push = 'hidden';
			}
			// Already on for this device: nothing to ask.
			if (push === 'on') await goto('/onboarding/done', { replaceState: true });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Unable to reach the Raven server.');
		} finally {
			loading = false;
		}
	}

	onMount(load);

	/** Must run straight from the click: Safari only asks for permission then. */
	async function turnOn() {
		if (busy) return;
		busy = true;
		error = null;
		try {
			push = await enablePush(publicKey);
			if (push === 'on') await goto('/onboarding/done');
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			error = `Couldn’t turn on notifications. ${errorMessage(err, 'Try again.')}`;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Turn on notifications — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium" footer="Notifications" footerStep={stepLabel('notifications')}>
	<OnboardingSteps current="notifications" studentvueConnected />

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<section class="card panel">
			<div class="alert-error" role="alert">{loadError}</div>
			<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
		</section>
	{:else}
		<section class="card panel" aria-labelledby="notify-h">
			<header class="head">
				<span class="bell" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
						<path d="M10.3 20a2 2 0 0 0 3.4 0" />
					</svg>
				</span>
				<h1 id="notify-h" class="type-headline">Turn on notifications</h1>
			</header>

			<ul class="reasons">
				{#each reasons as reason (reason)}
					<li>{reason}</li>
				{/each}
			</ul>

			{#if push && help[push]}
				<div class="alert-info" role="status">{help[push]}</div>
			{/if}
			{#if error}
				<div class="alert-error" role="alert">{error}</div>
			{/if}

			<div class="actions">
				{#if push === 'off'}
					<button type="button" class="btn btn-primary" aria-disabled={busy} aria-busy={busy} onclick={turnOn}>
						{busy ? 'Turning on…' : 'Turn on notifications'}
					</button>
					<a href="/onboarding/done" class="btn btn-secondary">Not now</a>
				{:else}
					<a href="/onboarding/done" class="btn btn-primary">Continue</a>
				{/if}
			</div>
			<p class="sr-only" role="status" aria-live="polite">{busy ? 'Turning on notifications…' : ''}</p>

			<p class="field-hint">You can change this any time in Settings. It’s per device.</p>

			<div class="install">
				<h2 class="type-label">Install Raven</h2>
				<p class="field-hint">Chrome or Edge: browser menu → Install Raven</p>
				<p class="field-hint">Safari on a Mac: File → Add to Dock</p>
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
	.install h2,
	.panel p {
		margin: 0;
	}

	.bell {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 48px;
		min-height: 48px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		color: var(--color-primary);
	}

	.reasons {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		font-size: 14px;
		line-height: 21px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.install {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}
</style>
