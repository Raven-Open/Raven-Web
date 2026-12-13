<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { redirectIfUnauthorized } from '$lib/auth/guard';
	import { connectMinga, getMingaStatus } from '$lib/api/minga';
	import { isMingaCredentialRejection, stepLabel } from '$lib/onboarding/helpers';
	import { requireStudent, unreachableMessage } from '$lib/onboarding/session';
	import { leaveIfOnboarded } from '$lib/onboarding/guard';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import OnboardingSteps from '$lib/components/onboarding/OnboardingSteps.svelte';
	import '$lib/styles/app.css';

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let connected = $state(false);

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let submitting = $state(false);
	let formError = $state<string | null>(null);
	let passwordInput = $state<HTMLInputElement | null>(null);
	let continueLink = $state<HTMLAnchorElement | null>(null);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const user = await requireStudent();
			if (!user || (await leaveIfOnboarded(user))) return;
			email = user.email;
			const status = await getMingaStatus();
			connected = status.connected;
			if (status.email) email = status.email;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = unreachableMessage(err);
		} finally {
			loading = false;
		}
	}

	onMount(load);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		formError = null;
		if (!email.trim() || !password) {
			formError = 'Enter your Minga email and password.';
			return;
		}
		submitting = true;
		try {
			await connectMinga(email.trim(), password);
			password = '';
			connected = true;
			await tick();
			continueLink?.focus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			formError =
				err instanceof ApiError && isMingaCredentialRejection(err.status)
					? 'Minga didn’t accept that email and password.'
					: `Couldn’t connect Minga. ${unreachableMessage(err)}`;
			password = '';
			submitting = false; // A disabled input can't take focus.
			await tick();
			passwordInput?.focus();
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Connect Minga — Raven</title>
</svelte:head>

<AuthShell maxWidth="narrow" footer="Connect Minga" footerStep={stepLabel('minga')}>
	{#snippet headerRight()}
		{#if !connected}
			<a href="/onboarding/notifications" class="link skip">Skip for now</a>
		{/if}
	{/snippet}

	<OnboardingSteps current="minga" studentvueConnected />

	{#if loading}
		<p class="type-body muted" role="status">Loading…</p>
	{:else if loadError}
		<section class="card panel">
			<div class="alert-error" role="alert">{loadError}</div>
			<button type="button" class="btn btn-primary" onclick={load}>Try again</button>
		</section>
	{:else if connected}
		<section class="card panel done" aria-labelledby="minga-ok-h">
			<span class="check" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
					<path d="m5 12 5 5 9-10" />
				</svg>
			</span>
			<h1 id="minga-ok-h" class="type-headline">Minga is connected</h1>
			<p class="type-body muted">Pick your FlexTime choices on the FlexTime page.</p>
			<a href="/onboarding/notifications" class="btn btn-primary" bind:this={continueLink}>Continue</a>
		</section>
	{:else}
		<section class="card panel" aria-labelledby="minga-h">
			<header class="head">
				<h1 id="minga-h" class="type-headline">Connect Minga</h1>
				<p class="type-body muted">
					Raven signs you up for FlexTime as soon as registration opens, using choices you pick.
				</p>
			</header>

			<form class="stack" onsubmit={submit} novalidate>
				{#if formError}
					<div class="alert-error" role="alert">{formError}</div>
				{/if}

				<div class="field">
					<label for="minga-email" class="field-label">Minga email</label>
					<input
						id="minga-email"
						type="email"
						class="input"
						autocomplete="email"
						bind:value={email}
						disabled={submitting}
						required
					/>
				</div>

				<div class="field">
					<label for="minga-password" class="field-label">Minga password</label>
					<div class="input-icon-wrap">
						<input
							id="minga-password"
							type={showPassword ? 'text' : 'password'}
							class="input password-input"
							autocomplete="current-password"
							bind:value={password}
							bind:this={passwordInput}
							disabled={submitting}
							required
						/>
						<button
							type="button"
							class="icon-end-btn"
							aria-pressed={showPassword}
							aria-label={showPassword ? 'Hide password' : 'Show password'}
							onclick={() => (showPassword = !showPassword)}
						>
							{#if showPassword}
								<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.66 3.74M1 1l22 22" />
								</svg>
							{:else}
								<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
									<circle cx="12" cy="12" r="3" />
								</svg>
							{/if}
						</button>
					</div>
				</div>

				<div class="actions">
					<button type="submit" class="btn btn-primary" aria-disabled={submitting} aria-busy={submitting}>
						{submitting ? 'Connecting…' : 'Connect Minga'}
					</button>
					<a href="/onboarding/notifications" class="btn btn-secondary">Skip for now</a>
				</div>
				<p class="sr-only" role="status" aria-live="polite">{submitting ? 'Connecting Minga…' : ''}</p>

				<p class="field-hint">Your Minga password is saved encrypted, separate from your Raven password.</p>
			</form>
		</section>

		<a href="/help/minga-password?from=onboarding" class="link help-link">
			Sign in to Minga with Google? Create a Minga password first →
		</a>
	{/if}
</AuthShell>

<style>
	.skip {
		font-size: 14px;
		font-weight: 600;
	}

	.panel {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-lg);
	}

	.head h1,
	.head p,
	.done h1,
	.done p {
		margin: 0;
	}

	.head p {
		margin-top: 4px;
	}

	.done {
		align-items: flex-start;
	}

	.check {
		display: grid;
		place-items: center;
		width: 48px;
		min-height: 48px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		color: var(--color-primary);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.password-input {
		padding-right: 46px;
	}

	.icon-end-btn {
		position: absolute;
		right: 2px;
		width: 40px;
		min-height: 40px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.icon-end-btn:hover {
		color: var(--color-on-surface);
	}

	.help-link {
		font-size: 14px;
		text-align: center;
	}
</style>
