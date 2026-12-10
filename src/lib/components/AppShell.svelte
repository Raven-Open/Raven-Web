<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { formatDateTime } from '$lib/format';

	interface Props {
		userEmail: string;
		lastSyncedAt?: string | null;
		needsRelogin?: boolean;
		relogging?: boolean;
		onRelogin?: () => void;
		children: Snippet;
	}

	let {
		userEmail,
		lastSyncedAt = null,
		needsRelogin = false,
		relogging = false,
		onRelogin,
		children
	}: Props = $props();

	type IconName = 'classes' | 'attendance' | 'settings';

	const items: { href: string; label: string; icon: IconName }[] = [
		{ href: '/classes', label: 'Classes', icon: 'classes' },
		{ href: '/attendance', label: 'Attendance', icon: 'attendance' },
		{ href: '/settings', label: 'Settings', icon: 'settings' }
	];

	const path = $derived(page.url.pathname);
	const classroomActive = $derived(path === '/settings/classroom' || path.startsWith('/settings/classroom/'));

	function isActive(href: string): boolean {
		return path === href || path.startsWith(href + '/');
	}

	const initial = $derived(userEmail.trim().charAt(0).toUpperCase() || 'R');
	const synced = $derived(formatDateTime(lastSyncedAt));
</script>

{#snippet icon(name: IconName)}
	<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
		{#if name === 'classes'}
			<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v15H5.5A1.5 1.5 0 0 0 4 20.5z" />
			<path d="M4 20.5V5.5M8 8h7M8 11.5h5" />
		{:else if name === 'attendance'}
			<rect x="4" y="5" width="16" height="15" rx="2" />
			<path d="M4 9.5h16M8 3.5v3M16 3.5v3M9 14.5l2 2 4-4" />
		{:else}
			<circle cx="12" cy="12" r="3" />
			<path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" />
		{/if}
	</svg>
{/snippet}

<div class="shell">
	<aside class="sidebar" aria-label="Sidebar">
		<a href="/classes" class="brand" aria-label="Raven, go to classes">
			<span class="brand-mark" aria-hidden="true">R</span>
			<span class="brand-name">Raven</span>
		</a>
		<nav aria-label="Primary">
			<ul class="nav-list">
				{#each items as item (item.href)}
					<li>
						<a
							href={item.href}
							class="nav-link"
							class:active={isActive(item.href) && !(item.href === '/settings' && classroomActive)}
							aria-current={isActive(item.href) && !(item.href === '/settings' && classroomActive)
								? 'page'
								: undefined}
						>
							{@render icon(item.icon)}
							<span>{item.label}</span>
						</a>
						{#if item.href === '/settings'}
							<a
								href="/settings/classroom"
								class="nav-sub"
								class:active={classroomActive}
								aria-current={classroomActive ? 'page' : undefined}
							>
								Classroom setup
							</a>
						{/if}
					</li>
				{/each}
			</ul>
		</nav>
	</aside>

	<div class="column">
		<header class="topbar">
			<a href="/classes" class="brand brand-compact" aria-label="Raven, go to classes">
				<span class="brand-mark" aria-hidden="true">R</span>
				<span class="brand-name">Raven</span>
			</a>
			<div class="topbar-right">
				{#if synced}
					<p class="synced tabular-nums">Last synced {synced}</p>
				{/if}
				<a href="/settings" class="avatar" aria-label={`Account settings for ${userEmail}`}>
					<span aria-hidden="true">{initial}</span>
				</a>
			</div>
		</header>

		{#if needsRelogin}
			<div class="banner alert-info">
				<p>
					<strong>Background syncing is paused.</strong>
					If your StudentVUE password changed, <a href="/settings#studentvue">update it in Settings</a>.
					Otherwise log in to Raven again to resume. Your saved grades are still here.
				</p>
				<button type="button" class="btn btn-secondary btn-sm" disabled={relogging} onclick={() => onRelogin?.()}>
					{relogging ? 'Logging out…' : 'Log in again'}
				</button>
			</div>
		{/if}

		<main id="main-content" class="content" tabindex="-1">
			{@render children()}
		</main>
	</div>

	<nav class="bottom-nav" aria-label="Primary mobile">
		<ul>
			{#each items as item (item.href)}
				<li>
					<a
						href={item.href}
						class:active={isActive(item.href)}
						aria-current={isActive(item.href) ? 'page' : undefined}
					>
						{@render icon(item.icon)}
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</div>

<style>
	.shell {
		min-height: 100dvh;
		background-color: var(--color-background);
	}

	.column {
		min-width: 0;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		/* room for the bottom navigation on small screens */
		padding-bottom: calc(64px + env(safe-area-inset-bottom));
	}

	.sidebar {
		display: none;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		color: var(--color-on-background);
		text-decoration: none;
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

	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		height: 64px;
		padding: 0 var(--page-margin);
		background-color: var(--color-background);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.topbar-right {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		margin-left: auto;
		min-width: 0;
	}

	.synced {
		margin: 0;
		font-size: 12px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		color: var(--color-on-surface);
		font-family: var(--font-display);
		font-weight: 600;
		text-decoration: none;
	}

	.avatar:hover {
		border-color: var(--color-outline);
	}

	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		margin: var(--space-md) var(--page-margin) 0;
	}

	.banner p {
		margin: 0;
		flex: 1 1 240px;
	}

	.content {
		flex: 1;
		width: 100%;
		max-width: 1200px;
		margin: 0 auto;
		padding: var(--space-lg) var(--page-margin) var(--space-xl);
	}

	.content:focus {
		outline: none;
	}

	/* Bottom navigation (below 1024px) */
	.bottom-nav {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 30;
		padding-bottom: env(safe-area-inset-bottom);
		background-color: var(--color-background);
		border-top: 1px solid var(--color-outline-variant);
	}

	.bottom-nav ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
	}

	.bottom-nav a {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-height: 64px;
		color: var(--color-on-surface-variant);
		font-size: 12px;
		font-weight: 500;
		text-decoration: none;
	}

	.bottom-nav a.active {
		color: var(--color-primary);
		font-weight: 600;
	}

	.bottom-nav a.active::before {
		content: '';
		position: absolute;
		top: 0;
		width: 32px;
		height: 2px;
		background-color: var(--color-primary);
	}

	.bottom-nav li {
		position: relative;
		display: flex;
		justify-content: center;
	}

	.bottom-nav li a {
		width: 100%;
	}

	/* Desktop: persistent 240px sidebar */
	@media (min-width: 1024px) {
		.sidebar {
			position: fixed;
			inset: 0 auto 0 0;
			width: 240px;
			display: flex;
			flex-direction: column;
			gap: var(--space-lg);
			padding: 0 var(--space-md) var(--space-md);
			background-color: var(--color-surface-container-low);
			border-right: 1px solid var(--color-outline-variant);
		}

		.sidebar .brand {
			height: 64px;
			padding: 0 var(--space-sm);
		}

		.column {
			margin-left: 240px;
			padding-bottom: 0;
		}

		.brand-compact,
		.bottom-nav {
			display: none;
		}

		.topbar {
			padding: 0 var(--page-margin);
		}

		.content {
			padding-top: var(--space-xl);
		}
	}

	.nav-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.nav-link {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 44px;
		padding: 0 12px;
		border-radius: var(--radius-md);
		border: 1px solid transparent;
		color: var(--color-on-surface-variant);
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state);
	}

	.nav-link:hover {
		background-color: var(--color-surface-container);
		color: var(--color-on-surface);
	}

	.nav-link.active {
		background-color: var(--color-surface-container-lowest);
		border-color: var(--color-outline-variant);
		color: var(--color-primary);
		font-weight: 600;
	}

	.nav-sub {
		display: flex;
		align-items: center;
		min-height: 36px;
		margin-left: 44px;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		color: var(--color-on-surface-variant);
		font-size: 13px;
		text-decoration: none;
	}

	.nav-sub:hover,
	.nav-sub.active {
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	@media (max-width: 480px) {
		.synced {
			display: none;
		}
	}
</style>
