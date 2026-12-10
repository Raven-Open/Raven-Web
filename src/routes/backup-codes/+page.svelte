<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let codes = $state<string[]>([]);
	let confirmedSaved = $state(false);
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
			statusMessage = 'All 8 backup codes copied to clipboard.';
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

<AuthShell
	title="Save your backup codes"
	subtitle="Each code works once to unlock your account if you ever forget your password. We will not show them again."
>
	{#if codes.length > 0}
		<div class="card stack">
			<ol class="codes-grid" aria-label="Backup codes">
				{#each codes as code (code)}
					<li class="code-item type-mono">{code}</li>
				{/each}
			</ol>

			<div class="code-actions no-print">
				<button type="button" class="btn btn-secondary btn-sm" onclick={copyAll}>
					Copy all
				</button>
				<button type="button" class="btn btn-secondary btn-sm" onclick={downloadTxt}>
					Download .txt
				</button>
				<button type="button" class="btn btn-secondary btn-sm" onclick={printCodes}>
					Print
				</button>
			</div>

			{#if statusMessage}
				<p class="field-hint status-note" role="status" aria-live="polite">{statusMessage}</p>
			{/if}

			<p class="v1-note no-print">
				<span class="v1-tag">v1 only</span>
				<span>
					Backup codes are currently the only way to recover your account if you forget your
					password. Email reset and passkeys will come later.
				</span>
			</p>

			<div class="confirm-section no-print">
				<label class="check-row">
					<input type="checkbox" bind:checked={confirmedSaved} />
					<span>I've saved these codes somewhere safe</span>
				</label>

				<button
					type="button"
					class="btn btn-primary btn-block"
					disabled={!confirmedSaved}
					onclick={continueToApp}
				>
					Continue to Raven
				</button>
			</div>
		</div>
	{/if}
</AuthShell>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.codes-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-sm);
	}

	@media (min-width: 480px) {
		.codes-grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	.code-item {
		padding: 10px 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		text-align: center;
		letter-spacing: 0.04em;
		user-select: all;
	}

	.code-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.status-note {
		color: var(--color-primary);
		font-weight: 500;
	}

	.confirm-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-sm);
		border-top: 1px solid var(--color-outline-variant);
	}

	@media print {
		.no-print {
			display: none;
		}
	}
</style>
