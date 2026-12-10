<script lang="ts">
	import type { Snippet } from 'svelte';
	import RavenMark from './RavenMark.svelte';
	import ThemeSwitcher from './ThemeSwitcher.svelte';

	interface Props {
		maxWidth?: 'narrow' | 'medium' | 'wide';
		headerRight?: Snippet;
		/** Page name for the footer, e.g. "Sign up". No footer without it. */
		footer?: string;
		/** Right side of the footer, e.g. "Step 1 of 3". */
		footerStep?: string;
		children: Snippet;
	}

	let { maxWidth = 'narrow', headerRight, footer, footerStep, children }: Props = $props();
</script>

<div class="auth-shell">
	<header class="auth-header">
		<a href="/welcome" class="brand" aria-label="Raven home">
			<RavenMark size={32} />
			<span class="brand-name">Raven</span>
		</a>
		<div class="header-right">
			{#if headerRight}
				{@render headerRight()}
			{/if}
			<ThemeSwitcher />
		</div>
	</header>

	<main id="main-content" class={['auth-main', `w-${maxWidth}`]} tabindex="-1">
		{@render children()}
	</main>

	{#if footer}
		<footer class="auth-footer">
			<span>Raven · {footer}</span>
			{#if footerStep}<span class="tabular-nums">{footerStep}</span>{/if}
		</footer>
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
		height: 56px;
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
		display: flex;
		justify-content: space-between;
		gap: var(--space-md);
		padding: 12px var(--space-md);
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	@media (min-width: 640px) {
		.auth-header {
			height: 64px;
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
