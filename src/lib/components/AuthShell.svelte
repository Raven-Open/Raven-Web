<script lang="ts">
	import type { Snippet } from 'svelte';
	import ThemeSwitcher from './ThemeSwitcher.svelte';

	interface Props {
		title: string;
		subtitle?: string;
		maxWidth?: 'narrow' | 'wide';
		showThemeSwitcher?: boolean;
		children: Snippet;
	}

	let {
		title,
		subtitle,
		maxWidth = 'narrow',
		showThemeSwitcher = false,
		children
	}: Props = $props();
</script>

<div class="auth-page">
	<header class="auth-header">
		<a href="/welcome" class="brand" aria-label="Raven home">
			<span class="brand-mark" aria-hidden="true">R</span>
			<span class="brand-name">Raven</span>
		</a>
		<div class="header-right">
			<div class="class-dots" aria-hidden="true">
				<span class="class-dot" style="background-color: var(--color-class-bio)"></span>
				<span class="class-dot" style="background-color: var(--color-class-history)"></span>
				<span class="class-dot" style="background-color: var(--color-class-math)"></span>
				<span class="class-dot" style="background-color: var(--color-class-art)"></span>
				<span class="class-dot" style="background-color: var(--color-class-english)"></span>
			</div>
			{#if showThemeSwitcher}
				<ThemeSwitcher />
			{/if}
		</div>
	</header>

	<main id="main-content" class="auth-main" class:wide={maxWidth === 'wide'}>
		<div class="page-intro">
			<h1 class="type-headline">{title}</h1>
			{#if subtitle}
				<p class="type-body subtitle">{subtitle}</p>
			{/if}
		</div>

		{@render children()}
	</main>
</div>

<style>
	.auth-page {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		padding: var(--page-margin);
	}

	.auth-header {
		width: 100%;
		max-width: 960px;
		margin: 0 auto var(--space-lg);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		min-height: 44px;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		text-decoration: none;
		color: var(--color-on-background);
		min-height: 44px;
	}

	.brand-mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: var(--radius-sm);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 16px;
	}

	.brand-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 18px;
		letter-spacing: -0.2px;
	}

	.header-right {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.class-dots {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.auth-main {
		width: 100%;
		max-width: 460px;
		margin: auto;
		padding-bottom: var(--space-xl);
	}

	.auth-main.wide {
		max-width: 720px;
	}

	.page-intro {
		margin-bottom: var(--space-lg);
	}

	.subtitle {
		margin: 6px 0 0 0;
		color: var(--color-on-surface-variant);
	}

	@media print {
		.auth-header {
			display: none;
		}
	}
</style>
