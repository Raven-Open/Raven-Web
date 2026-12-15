<script lang="ts">
	import { onMount } from 'svelte';
	import { sendClassroomHandoffPush } from '$lib/api/push';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';

	/**
	 * Shown in place of Classroom content while Classroom isn't connected, like Minga's sign-in card on the
	 * FlexTime page. On a computer it links to setup. On a phone (Apps Script needs a computer) it hands the
	 * setup link to one: share or copy it, email it to yourself, or push it to another signed-in browser.
	 */
	let {
		description = 'Raven shows your classwork, announcements and due dates from Classroom next to your grades.',
		bare = false
	}: {
		description?: string;
		/** Without the card's border and heading, for use inside a modal that already names it. */
		bare?: boolean;
	} = $props();

	let origin = $state('');
	let canShare = $state(false);
	let sending = $state(false);
	let sendResult = $state<string | null>(null);
	let notice = $state<string | null>(null);

	onMount(() => {
		origin = location.origin;
		canShare = typeof navigator.share === 'function';
	});

	const setupUrl = $derived(origin ? `${origin}/settings/classroom` : '');
	const mailto = $derived.by(() => {
		if (!setupUrl) return '#';
		const subject = encodeURIComponent('Set up Google Classroom in Raven');
		const body = encodeURIComponent(`Open this link on a computer to connect Google Classroom to Raven:\n${setupUrl}`);
		return `mailto:${encodeURIComponent(authStore.user?.email ?? '')}?subject=${subject}&body=${body}`;
	});

	async function copy() {
		notice = null;
		try {
			await navigator.clipboard.writeText(setupUrl);
			uiStore.showToast({ message: 'Link copied.' });
		} catch {
			notice = 'Couldn’t copy the link. Select it below and copy it by hand.';
		}
	}

	async function share() {
		notice = null;
		try {
			await navigator.share({ title: 'Raven', text: 'Set up Google Classroom in Raven', url: setupUrl });
		} catch (err) {
			// Closing the share sheet isn't a failure.
			if (err instanceof DOMException && err.name === 'AbortError') return;
			await copy();
		}
	}

	/** This browser's own push endpoint, so the server doesn't send the link back to this phone. */
	async function ownEndpoint(): Promise<string | undefined> {
		try {
			const registration = await navigator.serviceWorker?.getRegistration();
			return (await registration?.pushManager?.getSubscription())?.endpoint;
		} catch {
			return undefined;
		}
	}

	async function sendToComputer() {
		if (sending) return;
		sending = true;
		sendResult = null;
		try {
			const { sent } = await sendClassroomHandoffPush(await ownEndpoint());
			sendResult =
				sent === 0
					? 'No other device has notifications turned on yet. Copy the link or email it to yourself instead.'
					: sent === 1
						? 'Sent a notification to your other device.'
						: `Sent a notification to your ${sent} other devices.`;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			sendResult = `Couldn’t send the notification. ${errorMessage(err, 'Try again.')}`;
		} finally {
			sending = false;
		}
	}
</script>

<section class={['stack', !bare && 'card']} aria-labelledby={bare ? undefined : 'classroom-setup-h'}>
	{#if !bare}
		<div>
			<h2 id="classroom-setup-h" class="type-title">Connect Google Classroom</h2>
			<p class="type-body muted intro desktop-only">{description}</p>
			<p class="type-body muted intro phone-only">
				Google Classroom setup needs a computer. Send yourself the link to continue there.
			</p>
		</div>
	{:else}
		<p class="type-body muted intro phone-only">
			Google Classroom setup needs a computer. Send yourself the link to continue there.
		</p>
	{/if}

	<div class="desktop-only">
		<a href="/settings/classroom" class="btn btn-primary">Set up Google Classroom</a>
	</div>
	<p class="type-body-sm muted">
		Raven only reads Classroom. Your class list is visible to Raven’s server and your grades stay encrypted.
		Disconnect Classroom, or delete your account in Settings, to remove it.
	</p>

	<div class="phone-only stack handoff">
		<div class="actions">
			{#if canShare}
				<button type="button" class="btn btn-primary" onclick={share}>Share link</button>
			{:else}
				<button type="button" class="btn btn-primary" onclick={copy}>Copy link</button>
			{/if}
			<a href={mailto} class="btn btn-secondary">Email link to self</a>
			<button type="button" class="btn btn-secondary" aria-busy={sending} aria-disabled={sending} onclick={sendToComputer}>
				Send to my computer
			</button>
		</div>
		{#if canShare}
			<button type="button" class="btn btn-ghost copy-link" onclick={copy}>Copy link</button>
		{/if}
		<p class="type-body-sm muted" role="status">{sendResult ?? ''}</p>
		{#if notice}
			<div class="alert-error" role="alert">{notice}</div>
		{/if}
		{#if setupUrl}
			<p class="type-body-sm url"><code>{setupUrl}</code></p>
		{/if}
	</div>
</section>

<style>
	h2 {
		margin: 0;
	}

	.intro {
		margin: 4px 0 0;
	}

	.desktop-only {
		display: none;
	}

	.handoff {
		gap: var(--space-sm);
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.copy-link {
		align-self: flex-start;
	}

	p {
		margin: 0;
	}

	.url {
		overflow-wrap: anywhere;
	}

	@media (min-width: 768px) {
		.phone-only {
			display: none;
		}

		.desktop-only {
			display: block;
		}
	}
</style>
