<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { redirectIfUnauthorized, errorMessage } from '$lib/auth/guard';
	import Modal from '$lib/components/Modal.svelte';
	import { readPromptDismissed, saveDismissal, type Dismissal } from '$lib/push/dismissal';
	import { enablePush, loadPush, removePush, type PushState } from '$lib/push/subscription';

	interface Props {
		/** `prompt` only shows while notifications are off, until dismissed; `setting` also turns them off. */
		variant: 'prompt' | 'setting';
		/** Page-specific reason shown in `variant="prompt"`. */
		context?: string;
	}

	let { variant, context = 'Turn on notifications so Raven can tell you when a sign-up fails.' }: Props = $props();

	let push = $state<PushState | null>(null);
	let publicKey = '';
	let busy = $state(false);
	/** Which way a request in flight is going, so only the matching button says "Turning …". */
	let pending = $state<'on' | 'off' | null>(null);
	let error = $state<string | null>(null);
	let turnedOnHere = $state(false);
	let doneEl = $state<HTMLParagraphElement | null>(null);
	let dismissed = $state(readPromptDismissed());
	/** The "remind me tomorrow / don't show again" modal. */
	let dismissing = $state(false);

	function dismiss(choice: Dismissal) {
		saveDismissal(choice);
		dismissing = false;
		dismissed = true;
	}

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
		pending = 'on';
		error = null;
		try {
			// The permission request has to start in this click: Safari ignores it after an await.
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
			pending = null;
		}
	}

	/** Shows "off" at once. `removePush` never throws, so it's checked afterwards and put back if it didn't take. */
	async function turnOff() {
		if (busy) return;
		busy = true;
		pending = 'off';
		error = null;
		const before = push;
		push = 'off';
		try {
			await removePush();
			const after = await loadPush().catch(() => null);
			if (after?.state === 'on') {
				push = before;
				error = 'Couldn’t turn off notifications. Try again.';
			}
		} finally {
			busy = false;
			pending = null;
		}
	}
</script>

{#snippet onButton()}
	<button type="button" class="btn btn-secondary btn-sm" aria-disabled={busy} aria-busy={pending === 'on'} onclick={turnOn}>
		{pending === 'on' ? 'Turning on…' : 'Turn on'}<span class="sr-only"> notifications</span>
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
		<!-- One button for both ways, so keyboard focus stays on it when the state flips. -->
		{#if push === 'off' || push === 'on'}
			<button
				type="button"
				class="btn btn-secondary btn-sm"
				aria-disabled={busy}
				aria-busy={pending !== null}
				onclick={push === 'on' ? turnOff : turnOn}
			>
				{push === 'on' ? 'Turn off' : pending === 'on' ? 'Turning on…' : 'Turn on'}<span class="sr-only"> notifications</span>
			</button>
		{/if}
		{#if error}
			<div class="alert-error wide" role="alert">{error}</div>
		{/if}
	</section>
{:else if variant === 'prompt' && !dismissed && push && push !== 'hidden' && (push !== 'on' || turnedOnHere)}
	<section class="card control prompt" aria-label="Notifications">
		{#if push === 'on'}
			<p class="type-body-sm" role="status" tabindex="-1" bind:this={doneEl}>Notifications are on.</p>
		{:else}
			<div class="text">
				<p class="type-label">{context}</p>
				<p class="field-hint" role="status">{help[push] ?? ''}</p>
			</div>
			{#if push === 'off'}
				{@render onButton()}
			{/if}
			<button type="button" class="dismiss" aria-label="Dismiss" aria-haspopup="dialog" onclick={() => (dismissing = true)}>
				<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
					<path d="M6 6l12 12M18 6 6 18" />
				</svg>
			</button>
			{#if error}
				<div class="alert-error wide" role="alert">{error}</div>
			{/if}
		{/if}
	</section>
{/if}

{#if dismissing}
	<Modal title="Dismiss this reminder?" width="narrow" onClose={() => (dismissing = false)}>
		<div class="stack">
			<button type="button" class="btn btn-secondary" onclick={() => dismiss('tomorrow')}>Remind me tomorrow</button>
			<button type="button" class="btn btn-secondary" onclick={() => dismiss('never')}>Don’t show again</button>
		</div>
	</Modal>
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

	/* The prompt is a thin bar: the text wraps before the buttons do. */
	.control.prompt {
		gap: var(--space-xs) var(--space-sm);
		min-height: 46px;
		padding: var(--space-xs) var(--space-xs) var(--space-xs) var(--space-md);
	}

	.prompt .text {
		min-width: 0;
	}

	.dismiss {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.dismiss:hover {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-high);
	}

	@media (min-width: 768px) {
		.dismiss {
			width: 36px;
			height: 36px;
		}
	}
</style>
