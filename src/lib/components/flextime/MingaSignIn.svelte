<script lang="ts">
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { connectMinga } from '$lib/api/minga';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';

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
	let error = $state<string | null>(null);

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
					: errorMessage(err, 'Could not sign in to Minga. Try again.');
		} finally {
			busy = false;
		}
	}
</script>

<section class="card stack" aria-labelledby="minga-h">
	<div>
		<h2 id="minga-h" class="type-title">{relogin ? 'Auto-signup is off' : 'Sign in to Minga'}</h2>
		<p class="type-body muted intro">
			{relogin && inactiveOff
				? "You hadn't opened Raven in a while. Open Raven to turn it back on: it comes back by itself within a minute (reload this page), or sign in to Minga again below. Your saved choices are kept."
				: relogin
				? 'Sign in to Minga again to turn it back on. Your saved choices are kept.'
				: 'Raven signs you up for FlexTime as soon as registration opens. Your Minga password is saved encrypted and used only to sign you up. Disconnect Minga or delete your account in Settings to remove it.'}
		</p>
	</div>
	<form class="stack" onsubmit={submit} novalidate>
		{#if error}
			<div id="minga-error" class="alert-error" role="alert">{error}</div>
		{/if}
		<div class="field">
			<label class="field-label" for="minga-email">Minga email</label>
			<input
				id="minga-email"
				class="input"
				type="email"
				autocomplete="off"
				bind:value={email}
				disabled={busy}
				aria-describedby={error ? 'minga-error' : undefined}
				required
			/>
		</div>
		<div class="field">
			<label class="field-label" for="minga-password">Minga password</label>
			<PasswordInput
				id="minga-password"
				bind:value={password}
				disabled={busy}
				describedby={error ? 'minga-error' : undefined}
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
</section>

<style>
	h2 {
		margin: 0;
	}

	.intro {
		margin: 4px 0 0;
	}

	.help-hint {
		margin: 0;
	}
</style>
