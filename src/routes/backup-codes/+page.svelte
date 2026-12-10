<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let codes = $state<string[]>([]);
	let confirmedSaved = $state(false);
	let copied = $state(false);
	let statusMessage = $state('');

	onMount(() => {
		const pending = authStore.pendingBackupCodes;
		if (!pending || pending.length === 0) {
			if (authStore.user) {
				goto('/classes', { replaceState: true });
			} else {
				goto('/login', { replaceState: true });
			}
			return;
		}
		codes = pending;
	});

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

	async function continueToApp() {
		authStore.clearPendingBackupCodes();
		await goto('/classes', { replaceState: true });
	}
</script>

<svelte:head>
	<title>Save your backup codes — Raven</title>
</svelte:head>

<AuthShell footerLabel="Backup codes" maxWidth="medium">
	{#if codes.length > 0}
		<section class="card codes-card">
			<header class="card-head">
				<h1 class="type-headline">Save your backup codes</h1>
				<p class="type-body muted">
					Use a code to log in if you forget your password. Each code works once.
				</p>
			</header>

			<ol class="codes-grid" aria-label="Backup codes">
				{#each codes as code (code)}
					<li class="code-item type-mono">{code}</li>
				{/each}
			</ol>

			<div class="code-actions no-print">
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

			{#if statusMessage}
				<p class="field-hint status-note" role="status" aria-live="polite">{statusMessage}</p>
			{/if}

			<div class="warn-strip no-print">
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01" />
				</svg>
				<p class="type-body-sm muted">
					Shown once — only recovery method for now (email reset and passkeys coming soon).
				</p>
			</div>

			<label class="check-row compact-check no-print">
				<input type="checkbox" bind:checked={confirmedSaved} />
				<span class="type-body">I’ve saved these codes somewhere safe</span>
			</label>

			<footer class="card-footer no-print">
				<button
					type="button"
					class="btn btn-primary"
					disabled={!confirmedSaved}
					onclick={continueToApp}
				>
					Continue
				</button>
			</footer>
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
		grid-template-columns: 1fr;
		gap: var(--space-sm);
	}

	@media (min-width: 500px) {
		.codes-grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	.code-item {
		padding: 9px 10px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		text-align: center;
		font-size: 12px;
		letter-spacing: 0.03em;
		user-select: all;
	}

	:global(:root[data-theme='dark']) .code-item {
		background-color: var(--color-surface-container);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .code-item {
			background-color: var(--color-surface-container);
		}
	}

	.code-actions {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-sm);
	}

	@media (min-width: 500px) {
		.code-actions {
			display: flex;
			flex-wrap: wrap;
		}
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.warn-strip {
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
		padding: 10px 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface);
	}

	.warn-strip svg {
		flex-shrink: 0;
		margin-top: 1px;
	}

	.warn-strip p {
		margin: 0;
	}

	.compact-check {
		min-height: 36px;
		padding: 2px 0;
		align-items: center;
	}

	.compact-check input[type='checkbox'] {
		margin: 0;
	}

	.card-footer {
		display: flex;
		justify-content: flex-end;
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	@media (max-width: 499px) {
		.card-footer button {
			width: 100%;
		}
	}

	@media print {
		.no-print {
			display: none;
		}
	}
</style>
