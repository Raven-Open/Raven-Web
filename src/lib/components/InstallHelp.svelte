<script lang="ts">
	import { onMount } from 'svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { detectInstallPlatform, installGuide, type InstallEnv } from '$lib/pwa/install';

	/**
	 * Steps to install Raven for this exact browser. Put it in a modal or inline; it has no heading
	 * of its own, so the place that shows it names it ("Install Raven").
	 */
	let { onInstalled }: { /** Called after the browser's own install dialog was shown. */ onInstalled?: () => void } = $props();

	let env = $state<Omit<InstallEnv, 'canPrompt' | 'standalone'> | null>(null);

	onMount(() => {
		env = { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints };
	});

	const platform = $derived(
		env
			? detectInstallPlatform({
					...env,
					standalone:
						uiStore.installed || (navigator as Navigator & { standalone?: boolean }).standalone === true,
					canPrompt: uiStore.installPrompt !== null
				})
			: null
	);
	const guide = $derived(platform ? installGuide(platform) : null);

	/** The browser lets a prompt be used once, so it's dropped first. */
	async function install() {
		const prompt = uiStore.installPrompt;
		if (!prompt) return;
		uiStore.installPrompt = null;
		await prompt.prompt();
		onInstalled?.();
	}
</script>

{#if guide}
	<div class="install-help stack">
		<p class="type-body lead">{guide.lead}</p>

		{#if platform === 'chromium-prompt'}
			<div>
				<button type="button" class="btn btn-primary" onclick={install}>Install Raven</button>
			</div>
		{:else if guide.steps.length > 0}
			<ol class="steps">
				{#each guide.steps as step (step)}
					<li class="type-body">{step}</li>
				{/each}
			</ol>
		{/if}

		{#if guide.note}
			<p class="type-body-sm muted note">{guide.note}</p>
		{/if}
	</div>
{/if}

<style>
	.install-help {
		gap: var(--space-compact);
	}

	p {
		margin: 0;
	}

	.steps {
		margin: 0;
		padding-left: var(--space-lg);
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.note {
		padding-top: var(--space-compact);
		border-top: 1px solid var(--color-outline-variant);
	}
</style>
