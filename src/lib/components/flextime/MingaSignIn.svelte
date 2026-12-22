<script lang="ts">
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { connectMinga, getMingaStatus } from '$lib/api/minga';
	import { redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { mingaSignInMode } from '$lib/flextime/helpers';

	interface Props {
		initialEmail: string;
		/** The saved login stopped working, as opposed to never having signed in. */
		relogin: boolean;
		/** Off only because Raven wasn't opened for a while; opening Raven turns it back on. */
		inactiveOff?: boolean;
		onConnected: () => void;
	}

	let { initialEmail, relogin, inactiveOff = false, onConnected }: Props = $props();

	let email = $state(untrack(() => initialEmail));
	let password = $state('');
	let busy = $state(false);
	let checking = $state(false);
	let resumeFailed = $state(false);
	let error = $state<string | null>(null);

	const mode = $derived(mingaSignInMode(relogin, inactiveOff));
	const showForm = $derived(mode !== 'inactive' || resumeFailed);

	async function checkStatus() {
		if (checking) return;
		checking = true;
		error = null;
		try {
			const next = await getMingaStatus();
			if (!next.connected || !next.needs_relogin || !next.inactive_off) {
				onConnected();
				return;
			}
			resumeFailed = true;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			resumeFailed = true;
			error = userError(err, 'Couldn’t check your Minga status. Try again.');
		} finally {
			checking = false;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		if (!email.trim() || !password) {
			error = 'Enter your Minga email and password.';
			return;
		}
		busy = true;
		error = null;
		try {
			await connectMinga(email.trim(), password);
			password = '';
			onConnected();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			error =
				err instanceof ApiError && err.status === 429
					? 'Too many sign-in attempts. Try again in a while.'
					: userError(err, 'Couldn’t sign in to Minga. Try again.');
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="card stack"
	aria-labelledby={mode === 'connect' ? 'minga-h' : undefined}
	aria-label={mode === 'inactive' ? 'FlexTime auto-signup status' : mode === 'relogin' ? 'Sign in to Minga' : undefined}
>
	{#if mode === 'connect'}
		<div>
			<h2 id="minga-h" class="type-title">Sign in to Minga</h2>
			<p class="type-body muted intro">
				Raven signs you up for FlexTime as soon as registration opens. Your Minga password is saved encrypted and used only to sign you up. Disconnect Minga or delete your account in Settings to remove it.
			</p>
		</div>
	{:else if mode === 'inactive'}
		<div class="stack status-block">
			<p class="type-body" role="status">
				{resumeFailed
					? 'Auto-signup is still off after 15 days away.'
					: 'Auto-signup turned off after 15 days away. Turning it back on…'}
			</p>
			<p class="type-body-sm muted">
				{resumeFailed
					? 'Try again in a moment, or sign in to Minga below. Your saved choices are kept.'
					: 'Your saved choices are kept.'}
			</p>
			<button type="button" class="btn btn-secondary check-btn" disabled={checking} onclick={checkStatus}>
				{checking ? 'Checking…' : 'Check again'}
			</button>
		</div>
	{:else}
		<div id="minga-error" class="alert-error" role="alert">
			{error ?? 'Minga didn’t accept your saved password, so FlexTime auto-signup is paused. Enter your current Minga password below to turn it back on. Your saved choices are kept.'}
		</div>
	{/if}
	{#if showForm}
		<form class="stack" onsubmit={submit} novalidate>
			{#if error && mode !== 'relogin'}
				<div id="minga-error" class="alert-error" role="alert">{error}</div>
			{/if}
			<div class="field">
				<label class="field-label" for="minga-email">Minga email</label>
				<input
					id="minga-email"
					class="input"
					type="email"
					autocomplete="username"
					bind:value={email}
					disabled={busy}
					aria-describedby={error || mode === 'relogin' ? 'minga-error' : undefined}
					required
				/>
			</div>
			<div class="field">
				<label class="field-label" for="minga-password">Minga password</label>
				<PasswordInput
					id="minga-password"
					autocomplete="current-password"
					bind:value={password}
					disabled={busy}
					describedby={error || mode === 'relogin' ? 'minga-error' : undefined}
					required
				/>
			</div>
			<button type="submit" class="btn btn-primary" disabled={busy}>
				{busy ? 'Signing in…' : 'Sign in'}
			</button>
		</form>
		<p class="field-hint help-hint">
			<a href="/help/minga-password?from=flextime" class="link">Sign in to Minga with Google?</a>
		</p>
	{/if}
</section>

<style>
	h2,
	p {
		margin: 0;
	}

	.intro {
		margin-top: 4px;
	}

	.status-block {
		gap: var(--space-sm);
	}

	.check-btn {
		align-self: flex-start;
	}
</style>
