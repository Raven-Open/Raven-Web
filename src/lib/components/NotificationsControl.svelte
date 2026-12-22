<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { redirectIfUnauthorized, errorMessage } from '$lib/auth/guard';
	import { recordFunnelEvent, type FunnelEventName } from '$lib/api/funnel';
	import { readPromptDismissed, saveDismissal, type Dismissal } from '$lib/push/dismissal';
	import {
		PUSH_PROMPT_EVENTS,
		hasRealGrades,
		hasSeenRealGrades,
		markRealGradesSeen,
		shouldShowPushPrompt
	} from '$lib/push/prompt';
	import { notificationsOffHint } from '$lib/push/offHint';
	import { enablePush, loadPush, removePush, type PushState } from '$lib/push/subscription';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { page } from '$app/state';

	interface Props {
		/** `prompt` only shows while notifications are off, until dismissed; `setting` also turns them off. */
		variant: 'prompt' | 'setting';
		/** Page-specific reason shown in `variant="prompt"`. */
		context?: string;
		/** Reports the live device push state whenever it loads or changes. */
		onStateChange?: (state: PushState | null) => void;
		/**
		 * `variant="setting"`: which alerts the student's connections can send, for the hint while
		 * off. `null` while that isn't known yet, so the hint isn't written twice.
		 */
		alerts?: { grades: boolean; flextime: boolean } | null;
	}

	let {
		variant,
		context = 'Turn on notifications so Raven can tell you when a sign-up fails.',
		onStateChange,
		alerts = null
	}: Props = $props();

	let push = $state<PushState | null>(null);
	let dismissing = $state(false);
	let dismissTimer: ReturnType<typeof setTimeout> | null = null;

	$effect(() => {
		onStateChange?.(push);
	});
	let publicKey = '';
	let busy = $state(false);
	/** Which way a request in flight is going, so only the matching button says "Turning …". */
	let pending = $state<'on' | 'off' | null>(null);
	let error = $state<string | null>(null);
	/** What the browser's dialog ended with, kept on screen after the prompt's own conditions stop holding. */
	let answered = $state<'on' | 'denied' | null>(null);
	let doneEl = $state<HTMLParagraphElement | null>(null);
	let dismissed = $state(readPromptDismissed());

	// Auto-dismiss "Notifications are on." after 5s; keep "denied" visible so the student can read it.
	$effect(() => {
		if (variant !== 'prompt' || answered !== 'on') return;
		let collapseTimer: ReturnType<typeof setTimeout> | null = null;
		const autoTimer = setTimeout(() => {
			const reduced =
				typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
			if (reduced) {
				answered = null;
				return;
			}
			dismissing = true;
			collapseTimer = setTimeout(() => {
				collapseTimer = null;
				answered = null;
				dismissing = false;
			}, 260);
		}, 5000);
		return () => {
			clearTimeout(autoTimer);
			if (collapseTimer !== null) {
				clearTimeout(collapseTimer);
				collapseTimer = null;
			}
		};
	});

	const userId = $derived(authStore.user?.id ?? null);
	/** Raven's own prompt waits until the student has seen real grades (#48). Remembered on this device. */
	let seenGrades = $state(false);
	$effect(() => {
		if (variant !== 'prompt') return;
		if (!userId) {
			seenGrades = false;
			return;
		}
		if (hasSeenRealGrades(userId) || hasRealGrades(studentVueStore.courses)) {
			markRealGradesSeen(userId);
			seenGrades = true;
		} else {
			seenGrades = false;
		}
	});

	const promptShown = $derived(
		variant === 'prompt' &&
			shouldShowPushPrompt({ pushState: push, hasRealGrades: seenGrades, dismissed, pathname: page.url.pathname })
	);

	/** Fire and forget: the funnel never blocks or breaks the prompt. */
	function track(event: FunnelEventName) {
		recordFunnelEvent(event);
	}

	let shownRecorded = false;
	$effect(() => {
		if (promptShown && !shownRecorded) {
			shownRecorded = true;
			track(PUSH_PROMPT_EVENTS.shown);
		}
	});

	function dismiss(choice: Dismissal) {
		if (dismissing) return;
		saveDismissal(choice);
		if (choice === 'never') track(PUSH_PROMPT_EVENTS.never);
		const reduced =
			typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		if (reduced) {
			dismissed = true;
			return;
		}
		dismissing = true;
		dismissTimer = setTimeout(() => {
			dismissTimer = null;
			dismissed = true;
			dismissing = false;
		}, 150);
	}

	const help: Partial<Record<PushState, string>> = {
		unsupported: 'This browser doesn’t support notifications.',
		denied: 'Notifications are blocked. Allow them for Raven in your browser’s site settings, then reload.',
		'needs-install':
			'On iPhone or iPad, add Raven to your Home Screen first (tap Share, then Add to Home Screen) and open it from there.'
	};

	onMount(() => {
		void (async () => {
			try {
				({ state: push, publicKey } = await loadPush());
			} catch {
				// An optional extra: if the server can't be asked, leave it out.
			}
		})();
		return () => {
			if (dismissTimer !== null) {
				clearTimeout(dismissTimer);
				dismissTimer = null;
			}
		};
	});

	async function turnOn() {
		if (busy) return;
		busy = true;
		pending = 'on';
		error = null;
		try {
			// The permission request has to start in this click: Safari ignores it after an await.
			push = await enablePush(publicKey);
			if (variant === 'prompt') {
				if (push === 'on') {
					answered = 'on';
					track(PUSH_PROMPT_EVENTS.accepted);
				} else if (push === 'denied') {
					answered = 'denied';
					track(PUSH_PROMPT_EVENTS.denied);
				}
				if (answered) {
					await tick();
					// The buttons are gone; keep keyboard focus on the result.
					doneEl?.focus();
				}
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

{#if variant === 'setting' && push && push !== 'hidden'}
	<section class="card control" aria-labelledby="notify-h">
		<div class="text">
			<h3 id="notify-h" class="type-subtitle">Notifications</h3>
			<p class="field-hint" role="status">
				{help[push] ??
					(push === 'on' ? 'On for this device' : alerts ? notificationsOffHint(alerts) : '')}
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
{:else if variant === 'prompt' && (answered || promptShown || dismissing)}
	<div class="prompt-collapse" class:dismissing>
		<div class="prompt-collapse-inner">
			<section class="card control prompt" aria-label="Notifications">
				{#if answered}
					<p class="type-body-sm" role="status" tabindex="-1" bind:this={doneEl}>
						{answered === 'on' ? 'Notifications are on.' : help.denied}
					</p>
				{:else}
					<div class="text">
						<p class="type-label">{context}</p>
						{#if push === 'needs-install'}
							<p class="field-hint">{help['needs-install']}</p>
						{/if}
					</div>
					<!-- "Never" is the same size and weight as "Turn on", in the same row (DESIGN.md §12). -->
					<div class="actions">
						{#if push === 'off'}
							<button type="button" class="btn btn-secondary" aria-disabled={busy} aria-busy={pending === 'on'} onclick={turnOn}>
								{pending === 'on' ? 'Turning on…' : 'Turn on'}<span class="sr-only"> notifications</span>
							</button>
						{/if}
						<button type="button" class="btn btn-secondary" onclick={() => dismiss('tomorrow')}>Not now</button>
						<button type="button" class="btn btn-secondary" onclick={() => dismiss('never')}>
							Never<span class="sr-only"> turn on notifications on this device</span>
						</button>
					</div>
					{#if error}
						<div class="alert-error wide" role="alert">{error}</div>
					{/if}
				{/if}
			</section>
		</div>
	</div>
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

	h3,
	p {
		margin: 0;
	}

	.field-hint:empty {
		display: none;
	}

	.wide {
		flex-basis: 100%;
	}

	/* Smooth collapse on dismiss (DESIGN.md §7). */
	.prompt-collapse {
		display: grid;
		grid-template-rows: 1fr;
		opacity: 1;
		transition:
			grid-template-rows var(--duration-exit) ease-out,
			opacity var(--duration-exit) ease-out;
	}

	.prompt-collapse.dismissing {
		grid-template-rows: 0fr;
		opacity: 0;
		pointer-events: none;
	}

	.prompt-collapse-inner {
		overflow: hidden;
		min-height: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		.prompt-collapse {
			transition: none;
		}
	}

	/* The prompt is a thin bar: keep the sentence readable before wrapping buttons. */
	.control.prompt {
		gap: var(--space-sm) var(--space-md);
		min-height: 46px;
		padding: var(--space-compact) var(--space-md);
	}

	.prompt .text {
		flex: 1 1 240px;
		min-width: min(240px, 100%);
	}

	@media (max-width: 639px) {
		.control.prompt {
			flex-direction: column;
			align-items: stretch;
		}

		/* In a column the 240px flex-basis would become a height. */
		.prompt .text {
			flex: 0 0 auto;
			min-width: 0;
		}
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
