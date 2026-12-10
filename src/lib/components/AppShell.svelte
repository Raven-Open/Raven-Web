<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { formatDateTime } from '$lib/format';
	import RavenMark from './RavenMark.svelte';
	import ThemeSwitcher from './ThemeSwitcher.svelte';

	interface Props {
		userEmail: string;
		lastSyncedAt?: string | null;
		syncing?: boolean;
		needsRelogin?: boolean;
		relogging?: boolean;
		onRelogin?: () => void;
		children: Snippet;
	}

	let {
		userEmail,
		lastSyncedAt = null,
		syncing = false,
		needsRelogin = false,
		relogging = false,
		onRelogin,
		children
	}: Props = $props();

	type IconName = 'classes' | 'attendance' | 'settings';

	const primaryNav: { href: string; label: string; icon: IconName }[] = [
		{ href: '/classes', label: 'Classes', icon: 'classes' },
		{ href: '/attendance', label: 'Attendance', icon: 'attendance' }
	];

	const mobileNav: { href: string; label: string; icon: IconName }[] = [
		{ href: '/classes', label: 'Classes', icon: 'classes' },
		{ href: '/attendance', label: 'Attendance', icon: 'attendance' },
		{ href: '/settings', label: 'Settings', icon: 'settings' }
	];

	const path = $derived(page.url.pathname);

	function isActive(href: string): boolean {
		return path === href || path.startsWith(href + '/');
	}

	const pageSection = $derived.by(() => {
		if (path.startsWith('/classes/')) return 'Class';
		if (path.startsWith('/classes')) return 'Classes';
		if (path.startsWith('/attendance')) return 'Attendance';
		if (path.startsWith('/settings/classroom')) return 'Google Classroom';
		if (path.startsWith('/settings')) return 'Settings';
		return 'Raven';
	});

	const backHref = $derived.by(() => {
		if (path.includes('/assignments/')) {
			const id = page.params.id;
			return id ? `/classes/${encodeURIComponent(id)}` : '/classes';
		}
		if (path.startsWith('/classes/')) return '/classes';
		if (path.startsWith('/settings/classroom')) return '/settings';
		return null;
	});

	const initial = $derived(userEmail.trim().charAt(0).toUpperCase() || 'R');
	const synced = $derived(formatDateTime(lastSyncedAt));
</script>

{#snippet icon(name: IconName)}
	<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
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
		<div class="sidebar-top">
			<a href="/classes" class="brand" aria-label="Raven, go to classes">
				<RavenMark size={32} />
				<span class="brand-name">Raven</span>
			</a>

			<nav aria-label="Primary">
				<ul class="nav-list">
					{#each primaryNav as item (item.href)}
						{@const active = isActive(item.href)}
						<li>
							<a
								href={item.href}
								class="nav-link"
								class:active
								aria-current={active ? 'page' : undefined}
							>
								<span class="nav-icon">{@render icon(item.icon)}</span>
								<span>{item.label}</span>
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</div>

		<div class="sidebar-bottom">
			<a
				href="/settings"
				class="nav-link"
				class:active={isActive('/settings')}
				aria-current={isActive('/settings') ? 'page' : undefined}
			>
				<span class="nav-icon">{@render icon('settings')}</span>
				<span>Settings</span>
			</a>

			<a href="/settings" class="profile-card" aria-label={`Account settings for ${userEmail}`}>
				<span class="profile-avatar" aria-hidden="true">{initial}</span>
				<span class="profile-meta">
					<span class="profile-email">{userEmail}</span>
					<span class="profile-sub">Account</span>
				</span>
			</a>
		</div>
	</aside>

	<div class="column">
		<header class="topbar">
			<div class="topbar-left">
				{#if backHref}
					<a href={backHref} class="back-btn mobile-only" aria-label="Go back">
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="M19 12H5m6-6-6 6 6 6" />
						</svg>
					</a>
				{:else}
					<a href="/classes" class="mobile-brand mobile-only" aria-label="Raven">
						<RavenMark size={30} />
					</a>
				{/if}
				<span class="topbar-title">{pageSection}</span>
			</div>

			<div class="topbar-right">
				<span class="sync-pill tabular-nums" role="status">
					{#if syncing}
						Syncing…
					{:else if synced}
						Synced {synced}
					{/if}
				</span>
				<ThemeSwitcher />
			</div>
		</header>

		{#if needsRelogin}
			<div class="banner alert-info">
				<p>
					<strong>Background syncing is paused.</strong>
					If your StudentVUE password changed, <a href="/settings#studentvue" class="link">update it in Settings</a>.
					Otherwise log in again to resume.
				</p>
				<button type="button" class="btn btn-secondary btn-sm" disabled={relogging} onclick={() => onRelogin?.()}>
					{relogging ? 'Logging out…' : 'Log in again'}
				</button>
			</div>
		{/if}

		<main id="main-content" class="content" tabindex="-1">
			{@render children()}
		</main>

		<footer class="app-footer">
			<span>Raven · {pageSection}</span>
			<span class="type-mono tabular-nums">
				{#if syncing}
					Syncing…
				{:else if synced}
					Synced {synced}
				{:else}
					Automatic sync on
				{/if}
			</span>
		</footer>
	</div>

	<nav class="bottom-nav" aria-label="Primary mobile">
		<ul>
			{#each mobileNav as item (item.href)}
				{@const active = isActive(item.href)}
				<li>
					<a
						href={item.href}
						class:active
						aria-current={active ? 'page' : undefined}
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

	.sidebar {
		display: none;
	}

	.column {
		min-width: 0;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding-bottom: calc(64px + env(safe-area-inset-bottom));
	}

	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		height: 56px;
		padding: 0 var(--space-md);
		background-color: var(--color-surface-container-lowest);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	:global(:root[data-theme='dark']) .topbar,
	:global(:root[data-theme='dark']) .bottom-nav,
	:global(:root[data-theme='dark']) .app-footer {
		background-color: var(--color-surface-container-low);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .topbar,
		:global(:root:not([data-theme='light'])) .bottom-nav,
		:global(:root:not([data-theme='light'])) .app-footer {
			background-color: var(--color-surface-container-low);
		}
	}

	.topbar-left {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.mobile-brand {
		display: inline-flex;
		text-decoration: none;
	}

	.back-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		text-decoration: none;
		flex-shrink: 0;
	}

	:global(:root[data-theme='dark']) .back-btn {
		background-color: var(--color-surface-container);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .back-btn {
			background-color: var(--color-surface-container);
		}
	}

	.topbar-title {
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		line-height: 24px;
		color: var(--color-on-surface);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.topbar-right {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex-shrink: 0;
	}

	.sync-pill {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		margin: var(--space-md) var(--space-md) 0;
	}

	.banner p {
		margin: 0;
		flex: 1 1 220px;
	}

	.content {
		flex: 1;
		width: 100%;
		max-width: 1200px;
		padding: var(--space-md);
	}

	.content:focus {
		outline: none;
	}

	.app-footer {
		display: none;
	}

	/* Mobile bottom navigation (Stitch exact 64px hairline bar) */
	.bottom-nav {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 30;
		padding-bottom: env(safe-area-inset-bottom);
		background-color: var(--color-surface-container-lowest);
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
		height: 64px;
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 500;
		text-decoration: none;
		transition: color var(--duration-state) var(--ease-state);
	}

	.bottom-nav a.active {
		color: var(--color-primary);
		font-weight: 600;
	}

	/* Desktop: persistent 240px left sidebar + 64px top bar + status footer */
	@media (min-width: 1024px) {
		.mobile-only,
		.bottom-nav {
			display: none;
		}

		.sidebar {
			position: fixed;
			inset: 0 auto 0 0;
			width: 240px;
			display: flex;
			flex-direction: column;
			justify-content: space-between;
			padding: var(--space-md);
			background-color: var(--color-surface-container-lowest);
			border-right: 1px solid var(--color-outline-variant);
		}

		:global(:root[data-theme='dark']) .sidebar {
			background-color: var(--color-surface-container-low);
		}

		@media (prefers-color-scheme: dark) {
			:global(:root:not([data-theme='light'])) .sidebar {
				background-color: var(--color-surface-container-low);
			}
		}

		.sidebar-top {
			display: flex;
			flex-direction: column;
			gap: var(--space-lg);
		}

		.brand {
			display: inline-flex;
			align-items: center;
			gap: var(--space-sm);
			padding: 4px 8px;
			text-decoration: none;
			color: var(--color-on-surface);
		}

		.brand-name {
			font-family: var(--font-display);
			font-size: 16px;
			font-weight: 600;
			line-height: 24px;
		}

		.nav-list {
			list-style: none;
			margin: 0;
			padding: 0;
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		.nav-link {
			display: flex;
			align-items: center;
			gap: 10px;
			padding: 8px 10px;
			border-radius: var(--radius-md);
			color: var(--color-on-surface-variant);
			font-size: 14px;
			font-weight: 600;
			text-decoration: none;
			transition:
				background-color var(--duration-state) var(--ease-state),
				color var(--duration-state) var(--ease-state);
		}

		.nav-icon {
			display: inline-flex;
			flex-shrink: 0;
		}

		.nav-link:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}

		.nav-link.active {
			background-color: color-mix(in srgb, var(--color-primary) 13%, transparent);
			color: var(--color-on-surface);
		}

		.nav-link.active .nav-icon {
			color: var(--color-primary);
		}

		.sidebar-bottom {
			display: flex;
			flex-direction: column;
			gap: var(--space-sm);
		}

		.profile-card {
			display: flex;
			align-items: center;
			gap: var(--space-sm);
			padding: var(--space-sm);
			border-radius: var(--radius-md);
			border: 1px solid var(--color-outline-variant);
			background-color: var(--color-surface-container-lowest);
			text-decoration: none;
			color: var(--color-on-surface);
			transition: border-color var(--duration-state) var(--ease-state);
		}

		:global(:root[data-theme='dark']) .profile-card {
			background-color: var(--color-surface-container);
		}

		@media (prefers-color-scheme: dark) {
			:global(:root:not([data-theme='light'])) .profile-card {
				background-color: var(--color-surface-container);
			}
		}

		.profile-card:hover {
			border-color: var(--color-outline);
		}

		.profile-avatar {
			width: 32px;
			height: 32px;
			border-radius: var(--radius-full);
			background-color: color-mix(in srgb, var(--color-primary) 15%, transparent);
			color: var(--color-primary);
			font-family: var(--font-display);
			font-weight: 700;
			font-size: 14px;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			flex-shrink: 0;
		}

		.profile-meta {
			display: flex;
			flex-direction: column;
			min-width: 0;
		}

		.profile-email {
			font-size: 13px;
			font-weight: 600;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.profile-sub {
			font-size: 12px;
			color: var(--color-on-surface-variant);
		}

		.column {
			margin-left: 240px;
			padding-bottom: 0;
		}

		.topbar {
			height: 64px;
			padding: 0 var(--space-lg);
		}

		.topbar-title {
			font-size: 20px;
			font-weight: 700;
		}

		.sync-pill {
			display: none;
		}

		.banner {
			margin: var(--space-lg) var(--space-lg) 0;
		}

		.content {
			padding: var(--space-lg);
		}

		.app-footer {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 12px var(--space-lg);
			background-color: var(--color-surface-container-lowest);
			border-top: 1px solid var(--color-outline-variant);
			font-size: 12px;
			font-weight: 500;
			color: var(--color-on-surface-variant);
		}
	}

	@media (max-width: 440px) {
		.sync-pill {
			display: none;
		}
	}
</style>
