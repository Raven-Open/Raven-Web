<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { redirectIfUnauthorized, errorMessage } from '$lib/auth/guard';
	import { enablePush, loadPush, removePush, type PushState } from '$lib/push/subscription';

	interface Props {
		/** `prompt` only shows while notifications are off; `setting` also turns them off. */
		variant: 'prompt' | 'setting';
	}

	let { variant }: Props = $props();

	let push = $state<PushState | null>(null);
	let publicKey = '';
	let busy = $state(false);
	let error = $state<string | null>(null);
	let turnedOnHere = $state(false);
	let doneEl = $state<HTMLParagraphElement | null>(null);

	const help: Partial<Record<PushState, string>> = {
		unsupported: 'This browser doesn’t support notifications.',
		denied: 'Notifications are blocked. Allow them for Raven in your browser’s site settings, then reload.',
		'needs-install':
			'On iPhone or iPad, add Raven to your Home Screen first (tap Share, then Add to Home Screen) and open it from there.'
	};

	onMount(async () => {
		try {
			({ state: push, publicKey } = await loadPush());
		} catch {
			// An optional extra: if the server can't be asked, leave it out.
		}
	});

	async function turnOn() {
		if (busy) return;
		busy = true;
		error = null;
		try {
			push = await enablePush(publicKey);
			if (push === 'on' && variant === 'prompt') {
				turnedOnHere = true;
				await tick();
				// The button is gone; keep keyboard focus where it was.
				doneEl?.focus();
			}
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			error = `Couldn’t turn on notifications. ${errorMessage(err, 'Try again.')}`;
		} finally {
			busy = false;
		}
	}

	async function turnOff() {
		if (busy) return;
		busy = true;
		error = null;
		await removePush();
		push = 'off';
		busy = false;
	}
</script>

{#snippet onButton()}
	<button type="button" class="btn btn-secondary btn-sm" aria-disabled={busy} onclick={turnOn}>
		{busy ? 'Turning on…' : 'Turn on'}<span class="sr-only"> notifications</span>
	</button>
{/snippet}

{#if variant === 'setting' && push && push !== 'hidden'}
	<section class="card control" aria-labelledby="notify-h">
		<div class="text">
			<h2 id="notify-h" class="type-subtitle">Notifications</h2>
			<p class="field-hint" role="status">
				{help[push] ?? (push === 'on' ? 'On for this device' : 'Off. Turn them on to hear when a FlexTime sign-up fails.')}
			</p>
		</div>
		{#if push === 'off'}
			{@render onButton()}
		{:else if push === 'on'}
			<button type="button" class="btn btn-secondary btn-sm" aria-disabled={busy} onclick={turnOff}>
				Turn off<span class="sr-only"> notifications</span>
			</button>
		{/if}
		{#if error}
			<div class="alert-error wide" role="alert">{error}</div>
		{/if}
	</section>
{:else if variant === 'prompt' && push && push !== 'hidden' && (push !== 'on' || turnedOnHere)}
	<section class="card control" aria-label="Notifications">
		{#if push === 'on'}
			<p class="type-body-sm" role="status" tabindex="-1" bind:this={doneEl}>Notifications are on.</p>
		{:else}
			<div class="text">
				<p class="type-label">Turn on notifications so Raven can tell you when a sign-up fails.</p>
				<p class="field-hint" role="status">{help[push] ?? ''}</p>
			</div>
			{#if push === 'off'}
				{@render onButton()}
			{/if}
			{#if error}
				<div class="alert-error wide" role="alert">{error}</div>
			{/if}
		{/if}
	</section>
{/if}

<style>
	.control {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
	}

	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 200px;
	}

	h2,
	p {
		margin: 0;
	}

	.field-hint:empty {
		display: none;
	}

	.wide {
		flex-basis: 100%;
	}
</style>
