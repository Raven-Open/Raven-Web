<script lang="ts">
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import { dismissNextSteps } from '$lib/api/auth';
	import { recordFunnelEvent } from '$lib/api/funnel';
	import { getMingaStatus } from '$lib/api/minga';
	import { loadPush } from '$lib/push/subscription';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { shouldShowNextSteps, type NextStepsState } from '$lib/classes/nextSteps';
	import ClassroomSetupCard from './classroom/ClassroomSetupCard.svelte';
	import InstallHelp from './InstallHelp.svelte';
	import Modal from './Modal.svelte';

	/** Collapse time for a dismissed card; instant under reduced motion. */
	const collapse = {
		get duration() {
			return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
		}
	};

	/** Omits the Connect Google Classroom row (the page shows its own setup card). */
	let { hideClassroom = false }: { hideClassroom?: boolean } = $props();

	/** Hidden at once on dismiss; the server remembers it for every device. */
	let dismissedHere = $state(false);
	/** Shown in the card when the server didn't save the dismissal and the card came back. */
	let dismissError = $state<string | null>(null);
	const dismissed = $derived(dismissedHere || authStore.user?.next_steps_dismissed === true);
	let mingaConnected = $state<boolean | null>(null);
	let pushSubscribed = $state<boolean | null>(null);
	let installHelp = $state(false);
	/** Phones can't set up Classroom, so the row opens the "send me this link" help instead. */
	let classroomHandoff = $state(false);

	onMount(() => {
		if (dismissed) return;
		let active = true;
		void Promise.all([
			getMingaStatus()
				.then((s) => s.connected)
				.catch(() => false),
			loadPush()
				.then((r) => r.state === 'on')
				.catch(() => false)
		]).then(([minga, push]) => {
			if (!active) return;
			mingaConnected = minga;
			pushSubscribed = push;
		});
		return () => {
			active = false;
		};
	});

	const stepState = $derived.by<NextStepsState | null>(() => {
		if (mingaConnected === null || pushSubscribed === null) return null;
		return {
			// A hidden row doesn't keep the card open.
			classroom: hideClassroom || classroomStore.connected,
			minga: mingaConnected,
			notifications: pushSubscribed,
			// Standalone ticks it by itself; older iOS Home Screen apps only set `navigator.standalone`.
			installed:
				uiStore.installed ||
				(typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true)
		};
	});

	// Not before `/auth/me` confirms the student: a hint-only boot would flash a card they already dismissed.
	const visible = $derived(authStore.user !== null && shouldShowNextSteps(dismissed, stepState));

	$effect(() => {
		const shown = visible && stepState !== null;
		uiStore.nextStepsShown = shown;
		return () => {
			uiStore.nextStepsShown = false;
		};
	});

	/**
	 * Dismissing is permanent on the server (only dev accounts can bring the card back), so nothing is
	 * sent until the "Dismissed." toast ends without Undo: Undo then really undoes it. The toast calls
	 * `commitDismiss` when it times out, is dismissed or replaced, or the page is leaving.
	 */
	function dismiss() {
		dismissError = null;
		dismissedHere = true;
		uiStore.showToast({
			message: 'Dismissed.',
			undoLabel: 'Undo',
			onUndo: () => {
				dismissedHere = false;
			},
			onExpire: commitDismiss
		});
	}

	async function commitDismiss() {
		try {
			await dismissNextSteps();
			recordFunnelEvent('next_steps_dismissed');
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			// Not saved: the card comes back with a note, and the next dismissal tries again.
			dismissedHere = false;
			dismissError = `Couldn’t dismiss Next steps. ${errorMessage(err, 'Try again.')}`;
		}
	}

	async function install() {
		const prompt = uiStore.installPrompt;
		if (!prompt) {
			installHelp = true;
			return;
		}
		uiStore.installPrompt = null;
		await prompt.prompt();
	}
</script>

{#snippet checkbox()}
	<span class="check" aria-hidden="true"></span>
{/snippet}

{#snippet chevronRight()}
	<svg class="chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d="m9 6 6 6-6 6" />
	</svg>
{/snippet}

{#if visible && stepState}
	<section class="next-steps" aria-labelledby="next-steps-title" out:slide={collapse}>
		<div class="head">
			<h2 id="next-steps-title" class="type-subtitle">Next steps</h2>
			<button type="button" class="dismiss-btn" aria-label="Dismiss next steps" onclick={dismiss}>
				<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
					<path d="M6 6l12 12M18 6 6 18" />
				</svg>
			</button>
		</div>

		{#if dismissError}
			<div class="alert-error" role="alert">{dismissError}</div>
		{/if}

		<!-- Finished steps are left out: the card only lists what's still to do. -->
		<ul class="list">
			{#if !hideClassroom && !stepState.classroom}
				<li>
					<a href="/settings/classroom" class="step-row desktop-only">
						<span class="step-left">
							{@render checkbox()}
							<span class="step-label">Connect Google Classroom</span>
						</span>
						{@render chevronRight()}
					</a>
					<button type="button" class="step-row mobile-only" aria-haspopup="dialog" onclick={() => (classroomHandoff = true)}>
						<span class="step-left">
							{@render checkbox()}
							<span class="step-label">Connect Google Classroom</span>
						</span>
						{@render chevronRight()}
					</button>
				</li>
			{/if}

			{#if !stepState.minga}
				<li>
					<a href="/flextime" class="step-row">
						<span class="step-left">
							{@render checkbox()}
							<span class="step-label">Set up FlexTime auto-signup</span>
						</span>
						{@render chevronRight()}
					</a>
				</li>
			{/if}

			{#if !stepState.notifications}
				<li>
					<a href="/settings" class="step-row">
						<span class="step-left">
							{@render checkbox()}
							<span class="step-label">Turn on notifications</span>
						</span>
						{@render chevronRight()}
					</a>
				</li>
			{/if}

			{#if !stepState.installed}
				<li>
					<button type="button" class="step-row" aria-haspopup={uiStore.installPrompt ? undefined : 'dialog'} onclick={install}>
						<span class="step-left">
							{@render checkbox()}
							<span class="step-label">Install Raven</span>
						</span>
						{@render chevronRight()}
					</button>
				</li>
			{/if}
		</ul>
	</section>
{/if}

{#if installHelp}
	<Modal title="Install Raven" width="narrow" onClose={() => (installHelp = false)}>
		<InstallHelp onInstalled={() => (installHelp = false)} />
	</Modal>
{/if}

{#if classroomHandoff}
	<Modal title="Connect Google Classroom" width="narrow" onClose={() => (classroomHandoff = false)}>
		<ClassroomSetupCard bare />
	</Modal>
{/if}

<style>
	.next-steps {
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		padding: 14px 16px;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		margin-bottom: 6px;
	}

	.dismiss-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-height: 44px;
		margin: -10px -10px -10px 0;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state);
	}

	.dismiss-btn:hover {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
	}

	.alert-error {
		margin-bottom: var(--space-xs);
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.list li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.step-row {
		width: 100%;
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 10px 0;
		border: none;
		background: transparent;
		font-family: var(--font-sans);
		font-size: 14px;
		line-height: 20px;
		text-align: left;
		color: var(--color-on-surface);
		text-decoration: none;
		cursor: pointer;
		transition: color var(--duration-state) var(--ease-state);
	}

	.list li:last-child .step-row {
		padding-bottom: 2px;
	}

	a.step-row:hover,
	button.step-row:hover {
		color: var(--color-primary);
	}

	.step-left {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	.step-label {
		min-width: 0;
	}

	.check {
		flex-shrink: 0;
		width: 16px;
		height: 16px;
		border-radius: 3px;
		border: 1px solid var(--color-outline);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	.desktop-only {
		display: none;
	}

	.mobile-only {
		display: flex;
	}

	@media (min-width: 640px) {
		.next-steps {
			padding: 16px 20px;
		}

		.head {
			margin-bottom: 10px;
		}
	}

	@media (min-width: 768px) {
		.dismiss-btn {
			width: 32px;
			height: 32px;
			margin: -4px -4px -4px 0;
		}

		.desktop-only {
			display: flex;
		}

		.mobile-only {
			display: none;
		}
	}
</style>
