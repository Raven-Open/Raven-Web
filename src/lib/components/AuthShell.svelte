<script lang="ts">
	import type { Snippet } from 'svelte';
	import RavenMark from './RavenMark.svelte';
	import PublicFooter from './PublicFooter.svelte';
	import ThemeSwitcher from './ThemeSwitcher.svelte';
	import { authStore } from '$lib/stores/auth.svelte';

	interface Props {
		maxWidth?: 'narrow' | 'medium' | 'wide';
		/** Align main content to top instead of vertically centered (useful for long pages like /privacy). */
		alignTop?: boolean;
		headerRight?: Snippet;
		/** Page name for the footer, e.g. "Sign up". When omitted, renders the standard public footer. */
		footer?: string;
		/** Hide the footer completely. */
		hideFooter?: boolean;
		/** Render the brand mark without a link (e.g. when leaving would lose one-time data). */
		disableBrandLink?: boolean;
		children: Snippet;
	}

	let {
		maxWidth = 'narrow',
		alignTop = false,
		headerRight,
		footer,
		hideFooter = false,
		disableBrandLink = false,
		children
	}: Props = $props();

	// Signed in (settings pages, onboarding), the brand goes straight into the app. `/` would get
	// there too, but only after showing the public shell, which looks like being signed out.
	const brandHref = $derived(authStore.user ? '/classes' : '/');
</script>

<div class="auth-shell">
	<header class="auth-header">
		{#if disableBrandLink}
			<span class="brand">
				<RavenMark size={32} />
				<span class="brand-name">Raven</span>
			</span>
		{:else}
			<a href={brandHref} class="brand" aria-label="Raven home">
				<RavenMark size={32} />
				<span class="brand-name">Raven</span>
			</a>
		{/if}
		<div class="header-right">
			{#if headerRight}
				{@render headerRight()}
			{/if}
			<ThemeSwitcher />
		</div>
	</header>

	<main
		id="main-content"
		class={['auth-main', `w-${maxWidth}`, alignTop && 'align-top']}
		tabindex="-1"
	>
		{@render children()}
	</main>

	{#if !hideFooter}
		{#if footer}
			<footer class="auth-footer">
				<span>Raven · {footer}</span>
			</footer>
		{:else}
			<PublicFooter />
		{/if}
	{/if}
</div>

<style>
	.auth-shell {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background-color: var(--color-background);
	}

	.auth-header {
		width: 100%;
		min-height: 56px;
		padding: 0 var(--space-md);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		background-color: var(--color-card);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		text-decoration: none;
		color: var(--color-on-surface);
	}

	.brand-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 16px;
		line-height: 24px;
	}

	.header-right {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.auth-main {
		flex: 1;
		width: 100%;
		min-width: 0;
		margin: 0 auto;
		padding: var(--space-lg) var(--space-md);
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		gap: var(--space-md);
	}

	.auth-main:focus {
		outline: none;
	}

	.auth-main.align-top {
		justify-content: flex-start;
		align-items: stretch;
	}

	.w-narrow {
		max-width: 472px;
	}

	.w-medium {
		max-width: 592px;
	}

	.w-wide {
		max-width: 1040px;
	}

	.auth-footer {
		padding: 12px var(--space-md);
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	@media (pointer: coarse) {
		/* Every link a page puts in the header (Sign up, Skip for now, Back, …) is a 44 px target. */
		.header-right :global(a),
		.brand {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
		}
	}

	@media (min-width: 640px) {
		.auth-header {
			min-height: 64px;
			padding: 0 var(--space-lg);
		}

		.auth-main {
			padding: var(--space-xl) var(--space-lg);
		}

		.auth-footer {
			padding-inline: var(--space-lg);
		}
	}

	@media print {
		.auth-footer,
		.auth-header {
			display: none;
		}
	}
</style>
