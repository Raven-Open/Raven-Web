<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { decideBackupCodesLeave, UNSAVED_BACKUP_CODES_MESSAGE } from '$lib/auth/backupCodes';
	import { readLastUser } from '$lib/auth/lastUser';
	import { errorMessage } from '$lib/auth/guard';
	import { finishIfConnected, ONBOARDING_ENTRY, studentvueConnected } from '$lib/onboarding/resume';
	import { takeSignupStudentvue } from '$lib/onboarding/session';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let codes = $state<string[]>([]);
	let confirmedSaved = $state(false);
	let copied = $state(false);
	let statusMessage = $state('');
	let continuing = $state(false);
	let continueError = $state<string | null>(null);
	let leavingAllowed = false;

	beforeNavigate(({ willUnload, cancel }) => {
		const action = decideBackupCodesLeave({
			hasCodes: codes.length > 0,
			leavingAllowed,
			willUnload
		});
		if (action === 'cancel_unload') {
			cancel();
		} else if (action === 'confirm_in_app' && !window.confirm(UNSAVED_BACKUP_CODES_MESSAGE)) {
			cancel();
		}
	});

	onMount(() => {
		const pending = authStore.pendingBackupCodes;
		if (pending && pending.length > 0) {
			codes = pending;
			return;
		}
		// No codes to show (a reload, a bookmark): a signed-in student goes to Classes. `authStore.user`
		// is empty until `/auth/me` answers, so ask the hint, then the server. Only a 401 means login.
		void leave();
	});

	async function leave() {
		if (authStore.user || readLastUser()) {
			await goto('/classes', { replaceState: true });
			return;
		}
		try {
			const user = await authStore.refreshMe();
			await goto(user ? '/classes' : '/login', { replaceState: true });
		} catch {
			// Not a 401 (offline, a server error): the app layout shows its own retry.
			await goto('/classes', { replaceState: true });
		}
	}

	onDestroy(() => {
		authStore.clearPendingBackupCodes();
	});

	async function copyAll() {
		if (codes.length === 0) return;
		try {
			await navigator.clipboard.writeText(codes.join('\n'));
			copied = true;
			statusMessage = 'All backup codes copied.';
			setTimeout(() => (copied = false), 1500);
		} catch {
			statusMessage = 'Could not copy automatically. Download or print your codes instead.';
		}
	}

	function downloadTxt() {
		if (codes.length === 0) return;
		const content = [
			'Raven Backup Codes',
			'Each code can be used once to log in if you forget your password.',
			'',
			...codes
		].join('\n');
		const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'raven-backup-codes.txt';
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
		statusMessage = 'Downloaded raven-backup-codes.txt.';
	}

	function printCodes() {
		window.print();
	}

	/**
	 * Signup already connected StudentVUE, so there is nothing left to set up: finish onboarding and
	 * open the grades. Without StudentVUE (not possible in v1) the student goes to connect it.
	 */
	async function continueSetup() {
		if (continuing) return;
		continuing = true;
		continueError = null;
		const said = takeSignupStudentvue();
		try {
			const next = await finishIfConnected(said ?? (await studentvueConnected()));
			leavingAllowed = true;
			authStore.clearPendingBackupCodes();
			await goto(next ?? ONBOARDING_ENTRY, { replaceState: true });
		} catch (err) {
			// The codes stay on screen: they are shown once, so keep guarding them.
			leavingAllowed = false;
			continueError = `Couldn’t continue. ${errorMessage(err, 'Try again.')}`;
		} finally {
			continuing = false;
		}
	}
</script>

<svelte:head>
	<title>Save your backup codes — Raven</title>
</svelte:head>

<AuthShell maxWidth="medium" hideFooter disableBrandLink>
	{#if codes.length > 0}
		<section class="card codes-card">
			<header class="card-head">
				<h1 class="type-headline">Save your backup codes</h1>
				<p class="type-body muted">
					There’s no ‘forgot password’ yet. If you forget your password, these codes are the only way back in. Each one works once.
				</p>
			</header>

			<ol class="codes-grid" aria-label="Backup codes">
				{#each codes as code (code)}
					<li class="code-item type-mono">{code}</li>
				{/each}
			</ol>

			<div class="code-actions-wrap no-print">
				<div class="code-actions">
					<button type="button" class="btn btn-secondary btn-sm" onclick={downloadTxt}>
						<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
						</svg>
						<span>Download</span>
					</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={copyAll}>
						<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<rect x="9" y="9" width="13" height="13" rx="2" />
							<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
						</svg>
						<span>{copied ? 'Copied' : 'Copy'}</span>
					</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={printCodes}>
						<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
							<rect x="6" y="14" width="12" height="8" />
						</svg>
						<span>Print</span>
					</button>
				</div>
				<span class="field-hint screenshot-hint">Or take a screenshot.</span>
			</div>

			{#if statusMessage}
				<p class="field-hint status-note" role="status" aria-live="polite">{statusMessage}</p>
			{/if}

			<p class="warning no-print">
				<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M12 4 3 19.5h18zM12 10v4M12 17v.01" />
				</svg>
				<span>Shown once. Save them before you leave this page.</span>
			</p>

			<label class="check-row compact-check no-print">
				<input type="checkbox" bind:checked={confirmedSaved} />
				<span>I’ve saved these codes</span>
			</label>

			{#if continueError}
				<div class="alert-error no-print" role="alert">{continueError}</div>
			{/if}

			<div class="card-foot no-print">
				<button type="button" class="btn btn-primary" disabled={!confirmedSaved || continuing} aria-busy={continuing} onclick={continueSetup}>
					Continue
				</button>
			</div>
		</section>
	{/if}
</AuthShell>

<style>
	.codes-card {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-md);
	}

	@media (min-width: 560px) {
		.codes-card {
			padding: var(--space-lg);
		}
	}

	.card-head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.card-head p {
		margin: 0;
	}

	.muted {
		color: var(--color-on-surface-variant);
	}

	.codes-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-sm);
	}

	.code-item {
		min-width: 0;
		padding: 8px 6px;
		overflow-wrap: anywhere;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		text-align: center;
		font-size: 13px;
		user-select: all;
	}

	.code-actions-wrap {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.code-actions {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--space-sm);
	}

	@media (min-width: 500px) {
		.code-actions-wrap {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-sm);
		}

		.code-actions {
			display: flex;
			flex-wrap: wrap;
		}
	}

	.screenshot-hint {
		overflow-wrap: anywhere;
	}

	.code-actions .btn {
		gap: 6px;
		padding-inline: 10px;
	}

	.code-actions svg {
		flex-shrink: 0;
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.warning {
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
		margin: 0;
		padding: 12px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.warning svg {
		flex-shrink: 0;
		margin-top: 1px;
		color: var(--color-tertiary);
	}

	.card-foot {
		display: flex;
		justify-content: flex-end;
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.compact-check {
		min-height: 36px;
		padding: 2px 0;
		align-items: center;
	}

	.compact-check input[type='checkbox'] {
		margin: 0;
	}

	@media print {
		.warning.no-print,
		.card-foot.no-print,
		.no-print {
			display: none;
		}
	}
</style>
