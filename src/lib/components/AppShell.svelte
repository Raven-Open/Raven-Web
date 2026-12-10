<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { formatSynced } from '$lib/format';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import RavenMark from './RavenMark.svelte';

	interface Props {
		lastSyncedAt?: string | null;
		syncing?: boolean;
		syncCooling?: boolean;
		coursesLoaded?: boolean;
		needsRelogin?: boolean;
		relogging?: boolean;
		onRelogin?: () => void;
		onSync?: () => void;
		children: Snippet;
	}

	let {
		lastSyncedAt = null,
		syncing = false,
		syncCooling = false,
		coursesLoaded = false,
		needsRelogin = false,
		relogging = false,
		onRelogin,
		onSync,
		children
	}: Props = $props();

	type IconName = 'classes' | 'attendance' | 'settings';

	const nav: { href: string; label: string; icon: IconName }[] = [
		{ href: '/classes', label: 'Classes', icon: 'classes' },
		{ href: '/attendance', label: 'Attendance', icon: 'attendance' },
		{ href: '/settings', label: 'Settings', icon: 'settings' }
	];

	const path = $derived(page.url.pathname);

	function isActive(href: string): boolean {
		return path === href || path.startsWith(href + '/');
	}

	/**
	 * What the top bar shows. A `title` is the page's `<h1>`; pages without one (a class or an
	 * assignment) have their own heading, so the bar only offers the way back.
	 */
	const bar = $derived.by<{ title?: string; back?: { href: string; label: string } }>(() => {
		const id = page.params.id ?? '';
		if (path.includes('/assignments/')) {
			const name = studentVueStore.courses.find((c) => c.id === id)?.name ?? 'Class';
			return { back: { href: `/classes/${encodeURIComponent(id)}`, label: name } };
		}
		if (path.startsWith('/classes/')) return { back: { href: '/classes', label: 'Classes' } };
		if (path.startsWith('/classes')) return { title: 'Classes' };
		if (path.startsWith('/attendance')) return { title: 'Attendance' };
		if (path.startsWith('/settings/classroom')) {
			return { title: 'Google Classroom', back: { href: '/settings', label: 'Settings' } };
		}
		if (path.startsWith('/settings')) return { title: 'Settings' };
		return { title: 'Raven' };
	});

	/** Sync time is shown once: in the top bar on phones, in the footer on desktop. */
	const syncText = $derived.by(() => {
		// StudentVUE freshness means nothing on settings or on a Classroom assignment.
		if (path.startsWith('/settings') || path.includes('/assignments/')) return '';
		if (syncing) return 'Syncing…';
		const when = formatSynced(lastSyncedAt);
		if (when) return `Synced ${when}`;
		return coursesLoaded ? 'Sync now' : '';
	});

	const canManualSync = $derived(Boolean(onSync) && !syncing && !syncCooling && !needsRelogin);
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

{#snippet backArrow()}
	<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d="M19 12H5m6-6-6 6 6 6" />
	</svg>
{/snippet}

{#snippet sidebarLink(item: (typeof nav)[number])}
	{@const active = isActive(item.href)}
	<a href={item.href} class="nav-link" class:active aria-current={active ? 'page' : undefined}>
		<span class="nav-icon">{@render icon(item.icon)}</span>
		<span>{item.label}</span>
	</a>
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
					{#each nav.slice(0, 2) as item (item.href)}
						<li>{@render sidebarLink(item)}</li>
					{/each}
				</ul>
			</nav>
		</div>

		{@render sidebarLink(nav[2])}
	</aside>

	<div class="column">
		<header class="topbar">
			<div class="topbar-left">
				{#if bar.back && bar.title}
					<a href={bar.back.href} class="back-btn" aria-label={`Back to ${bar.back.label}`}>
						{@render backArrow()}
					</a>
					<h1 class="topbar-title">{bar.title}</h1>
				{:else if bar.back}
					<a href={bar.back.href} class="back-link">
						<span class="back-btn">{@render backArrow()}</span>
						<span class="back-label"><span class="sr-only">Back to </span>{bar.back.label}</span>
					</a>
				{:else}
					<a href="/classes" class="mobile-brand" aria-label="Raven, go to classes">
						<RavenMark size={30} />
					</a>
					<h1 class="topbar-title">{bar.title}</h1>
				{/if}
			</div>

			{#if syncText}
				<button
					type="button"
					class="sync-btn sync-top tabular-nums"
					disabled={!canManualSync}
					title={syncing ? 'Syncing StudentVUE…' : syncCooling ? 'Recently synced' : 'Sync StudentVUE now'}
					aria-label={syncing ? 'Syncing StudentVUE' : `${syncText}. Tap to sync StudentVUE now`}
					onclick={() => onSync?.()}
				>
					{syncText}
				</button>
			{/if}
		</header>

		{#if needsRelogin}
			<div class="banner alert-info">
				<p>
					<strong>Sync is paused.</strong>
					Log in again, or <a href="/settings#studentvue" class="link">update your StudentVUE password</a>.
				</p>
				<button type="button" class="btn btn-secondary btn-sm" disabled={relogging} onclick={() => onRelogin?.()}>
					{relogging ? 'Logging out…' : 'Log in again'}
				</button>
			</div>
		{/if}

		<main id="main-content" class="content" tabindex="-1">
			{@render children()}
		</main>

		{#if syncText}
			<footer class="app-footer">
				<button
					type="button"
					class="sync-btn type-mono tabular-nums"
					disabled={!canManualSync}
					title={syncing ? 'Syncing StudentVUE…' : syncCooling ? 'Recently synced' : 'Sync StudentVUE now'}
					aria-label={syncing ? 'Syncing StudentVUE' : `${syncText}. Click to sync StudentVUE now`}
					onclick={() => onSync?.()}
				>
					{syncText}
				</button>
			</footer>
		{/if}
	</div>

	<nav class="bottom-nav" aria-label="Primary mobile">
		<ul>
			{#each nav as item (item.href)}
				{@const active = isActive(item.href)}
				<li>
					<a href={item.href} class:active aria-current={active ? 'page' : undefined}>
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
		padding-bottom: calc(65px + env(safe-area-inset-bottom));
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
		background-color: var(--color-card);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.topbar-left {
		display: flex;
		flex: 1;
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
		width: 36px;
		height: 36px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		color: var(--color-on-surface);
		text-decoration: none;
		flex-shrink: 0;
	}

	.back-link {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		color: var(--color-on-surface-variant);
		font-size: 14px;
		font-weight: 600;
		text-decoration: none;
	}

	.back-link:hover {
		color: var(--color-on-surface);
	}

	.back-label {
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.topbar-title {
		margin: 0;
		min-width: 0;
		font-family: var(--font-display);
		font-size: 17px;
		font-weight: 700;
		line-height: 24px;
		color: var(--color-on-surface);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.sync-btn {
		flex-shrink: 0;
		padding: 6px 2px;
		border: none;
		background: transparent;
		font-family: inherit;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 3px;
		text-decoration-thickness: 1px;
		transition: color var(--duration-state) var(--ease-state);
	}

	.sync-btn:hover:not(:disabled) {
		color: var(--color-on-surface);
	}

	.sync-btn:disabled {
		cursor: default;
		text-decoration: none;
		opacity: 0.75;
	}

	.sync-top {
		font-size: 11px;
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
		min-width: 0;
		max-width: 1200px;
		padding: var(--space-md);
	}

	.content:focus {
		outline: none;
	}

	.app-footer {
		display: none;
	}

	/* Pinned to the viewport. It stays put only while nothing on the page is wider than the screen. */
	.bottom-nav {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		width: 100%;
		z-index: 30;
		padding-bottom: env(safe-area-inset-bottom);
		background-color: var(--color-card);
		border-top: 1px solid var(--color-outline-variant);
	}

	.bottom-nav ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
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
		.bottom-nav,
		.mobile-brand,
		.sync-top {
			display: none;
		}

		.sidebar {
			position: fixed;
			top: 0;
			bottom: 0;
			left: 0;
			width: 240px;
			display: flex;
			flex-direction: column;
			justify-content: space-between;
			padding: var(--space-md);
			background-color: var(--color-card);
			border-right: 1px solid var(--color-outline-variant);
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
		}

		.banner {
			margin: var(--space-lg) var(--space-lg) 0;
		}

		.content {
			padding: var(--space-lg);
		}

		.app-footer {
			display: flex;
			justify-content: flex-end;
			padding: 10px var(--space-lg);
			border-top: 1px solid var(--color-outline-variant);
			color: var(--color-on-surface-variant);
		}

		.app-footer .sync-btn {
			font-size: 12px;
			padding: 2px 0;
		}
	}
</style>
