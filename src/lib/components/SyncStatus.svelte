<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { slide } from 'svelte/transition';

	/** Collapse time for a dismissed card; instant under reduced motion. */
	const collapse = {
		get duration() {
			return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
		}
	};
	import {
		controlLabel,
		formatUpdated,
		SYNCING_LABEL,
		type SyncIssue,
		type SyncIssueKind,
		type SyncSnapshot
	} from '$lib/sync/status';

	/** A page with its own sync (it shows its own footer) overrides the shared control. */
	interface OwnSync {
		syncedAt?: string | null;
		syncing: boolean;
		onSync: () => void;
	}

	interface Props {
		/** `control` is the button with the sync age; `banners` are the page-level problems. */
		variant: 'control' | 'banners';
		snapshot: SyncSnapshot;
		/** `Date.now()`, ticking, so ages stay current. */
		now: number;
		/** Control only: the phone's top bar, or the desktop footer. */
		placement?: 'top' | 'footer';
		own?: OwnSync | null;
		/** Banners only: kinds not worth showing on this page (its own screen already says it). */
		hide?: readonly SyncIssueKind[];
		onSync?: () => void;
		onDismiss?: (kind: SyncIssueKind) => void;
	}

	let { variant, snapshot, now, placement = 'top', own = null, hide = [], onSync, onDismiss }: Props = $props();

	// A labelled spinner shows only after about 200 ms and stays at least 300 ms, so quick syncs don't flash.
	const SHOW_AFTER_MS = 200;
	const SHOW_AT_LEAST_MS = 300;
	let spinnerShown = $state(false);
	let announcement = $state('');
	let shownAt = 0;
	let showTimer: ReturnType<typeof setTimeout> | null = null;
	let hideTimer: ReturnType<typeof setTimeout> | null = null;

	const working = $derived(own ? own.syncing : snapshot.syncing);
	/** Pages that omit `syncedAt` keep the shared StudentVUE/Classroom sync age and tooltip. */
	const hasOwnTime = $derived(own !== null && own.syncedAt !== undefined);

	function clearTimers() {
		if (showTimer !== null) clearTimeout(showTimer);
		if (hideTimer !== null) clearTimeout(hideTimer);
		showTimer = hideTimer = null;
	}

	$effect(() => {
		const active = working;
		untrack(() => {
			if (variant !== 'control') return;
			if (active) {
				if (hideTimer !== null) {
					clearTimeout(hideTimer);
					hideTimer = null;
				}
				if (!spinnerShown && showTimer === null) {
					showTimer = setTimeout(() => {
						showTimer = null;
						shownAt = Date.now();
						spinnerShown = true;
						announcement = 'Syncing';
					}, SHOW_AFTER_MS);
				}
			} else {
				if (showTimer !== null) {
					clearTimeout(showTimer);
					showTimer = null;
				}
				if (spinnerShown && hideTimer === null) {
					const left = Math.max(0, SHOW_AT_LEAST_MS - (Date.now() - shownAt));
					hideTimer = setTimeout(() => {
						hideTimer = null;
						spinnerShown = false;
						announcement = hasOwnTime ? formatUpdated(own?.syncedAt, Date.now()) : snapshot.ageText;
					}, left);
				}
			}
		});
	});

	onDestroy(clearTimers);

	const label = $derived(hasOwnTime ? formatUpdated(own?.syncedAt, now) : snapshot.ageText);
	const showSpinner = $derived(spinnerShown || (working && !label));
	const disabled = $derived(own ? own.syncing : !snapshot.canSync || !onSync);
	const title = $derived(hasOwnTime ? 'Sync now' : snapshot.tooltip.join('\n'));
	const accessibleName = $derived(
		hasOwnTime
			? label
				? `${showSpinner ? 'Syncing' : 'Sync now'}. ${label}`
				: showSpinner
					? 'Syncing'
					: 'Sync now'
			: controlLabel(snapshot, showSpinner)
	);

	function run() {
		if (own) own.onSync();
		else onSync?.();
	}

	const issues = $derived(snapshot.issues.filter((i) => !hide.includes(i.kind)));

	function act(issue: SyncIssue) {
		if (issue.actionKind === 'dismiss') onDismiss?.(issue.kind);
		else if (issue.actionKind === 'retry' || issue.actionKind === 'resume') onSync?.();
	}
</script>

{#if variant === 'control'}
	{#if label || working || spinnerShown}
		<span class="control {placement}">
			<button
				type="button"
				class="sync-btn tabular-nums"
				{disabled}
				{title}
				aria-label={accessibleName}
				onclick={run}
			>
				{#if showSpinner}
					<svg class="spinner" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true" focusable="false">
						<path d="M12 3a9 9 0 1 0 9 9" />
					</svg>
					<span>{SYNCING_LABEL}</span>
				{:else}
					<span>{label}</span>
				{/if}
			</button>
			<span class="sr-only" role="status">{announcement}</span>
		</span>
	{/if}
{:else if issues.length > 0}
	<div class="banners" out:slide={collapse}>
		{#each issues as issue (issue.id)}
			<div class="banner" out:slide={collapse} class:error={issue.severity === 'error'} role={issue.severity === 'error' ? 'alert' : 'status'}>
				<p>
					<strong>{issue.title}</strong>
					{issue.reason}
				</p>
				{#if issue.actionKind === 'link' && issue.actionHref}
					<a href={issue.actionHref} class="btn btn-secondary btn-sm">{issue.actionLabel}</a>
				{:else}
					<button
						type="button"
						class="btn btn-secondary btn-sm"
						disabled={issue.actionDisabled || (issue.actionKind !== 'dismiss' && snapshot.syncing)}
						onclick={() => act(issue)}
					>
						{issue.actionLabel}
					</button>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	.sync-btn {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		gap: var(--space-xs);
		min-width: 44px;
		min-height: 44px;
		padding: 0 var(--space-xs);
		border: none;
		background: transparent;
		font-family: inherit;
		font-size: 11px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 3px;
		text-decoration-thickness: 1px;
		transition: color var(--duration-state) var(--ease-state);
	}

	.sync-btn:disabled {
		cursor: default;
		text-decoration: none;
		opacity: 0.75;
	}

	.control.footer {
		display: none;
	}

	.spinner {
		flex-shrink: 0;
		animation: spin 800ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* The label says it's working; without motion the ring adds nothing. */
	@media (prefers-reduced-motion: reduce) {
		.spinner {
			display: none;
		}
	}

	.banners {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		margin: var(--space-md) var(--space-md) 0;
	}

	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-secondary-container);
		color: var(--color-on-secondary-container);
		font-size: 13px;
		line-height: 1.5;
	}

	.banner.error {
		border-color: var(--color-error);
		background-color: var(--color-error-container);
		color: var(--color-on-error-container);
	}

	.banner p {
		margin: 0;
		flex: 1 1 220px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	@media (hover: hover) and (pointer: fine) {
		.sync-btn:hover:not(:disabled) {
			color: var(--color-on-surface);
		}
	}

	/* Desktop: the control moves from the top bar to the footer, and gets smaller. */
	@media (min-width: 1024px) {
		.control.top {
			display: none;
		}

		.control.footer {
			display: inline-flex;
			align-items: center;
		}

		.control.footer .sync-btn {
			line-height: 1.2;
			min-width: 0;
			min-height: 24px;
			padding: 0;
			font-size: 12px;
		}

		.banners {
			margin: var(--space-lg) var(--space-lg) 0;
		}
	}
</style>
