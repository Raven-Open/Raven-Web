<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fade } from 'svelte/transition';
	import { page } from '$app/state';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import NumberFlow, { NumberFlowGroup } from '@number-flow/svelte';
	import { fadeDuration } from '$lib/ui/motion';
	import { GRADE_OPACITY_TIMING, GRADE_SPIN_TIMING, GRADE_TRANSFORM_TIMING } from '$lib/ui/numberFlow';
	import { whatIfLabel } from '$lib/components/grades/helpers';
	import { clearBackRestore, markBackRestore, saveScroll } from '$lib/navigation/restore';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { SIDEBAR_MAX, SIDEBAR_MIN, uiStore } from '$lib/stores/ui.svelte';
	import { deriveSyncSnapshot, type FlexTimeAttempt, type SyncIssue, type SyncIssueKind } from '$lib/sync/status';
	import { hidesIssue } from '$lib/sync/pageIssues';
	import { ShortcutController } from '$lib/actions/shortcuts';
	import { focusSearchInput, resolveSyncHandler } from '$lib/actions/shortcutHandlers';
	import AppFooter from './AppFooter.svelte';
	import InstallHelp from './InstallHelp.svelte';
	import GradeValue from './GradeValue.svelte';
	import InfoTip from './InfoTip.svelte';
	import Modal from './Modal.svelte';
	import NotificationBell from './NotificationBell.svelte';
	import NotificationsControl from './NotificationsControl.svelte';
	import RavenMark from './RavenMark.svelte';
	import ShortcutsModal from './ShortcutsModal.svelte';
	import SyncStatus from './SyncStatus.svelte';
	import { updateStore } from '$lib/stores/update.svelte';
	import { getStudentProfile } from '$lib/api/profile';
	import { readProfileCache, writeProfileCache } from '$lib/studentvue/profileCache';
	import { formatStudentFullName } from '$lib/studentvue/nameFormat';
	import { notificationPromptContext } from '$lib/push/prompt';

	interface Props {
		lastSyncedAt?: string | null;
		syncing?: boolean;
		syncCooling?: boolean;
		coursesLoaded?: boolean;
		needsRelogin?: boolean;
		classroomNeedsSetup?: boolean;
		syncResumed?: boolean;
		/** Sync paused after a server restart, until the student opens Raven again. */
		workerPaused?: boolean;
		/** Minga rejected the saved password, so FlexTime auto-signup is off. */
		mingaLoginRefused?: boolean;
		/** A FlexTime signup Minga refused or didn't confirm. */
		flexTimeRefusal?: FlexTimeAttempt | null;
		onDismissSyncResumed?: () => void;
		onSync?: () => void;
		children: Snippet;
	}

	let {
		lastSyncedAt = null,
		syncing = false,
		syncCooling = false,
		coursesLoaded = false,
		needsRelogin = false,
		classroomNeedsSetup = false,
		syncResumed = false,
		workerPaused = false,
		mingaLoginRefused = false,
		flexTimeRefusal = null,
		onDismissSyncResumed,
		onSync,
		children
	}: Props = $props();

	type IconName = 'home' | 'due' | 'classes' | 'me' | 'attendance' | 'flextime' | 'settings' | 'install';
	interface NavItem {
		href: string;
		label: string;
		icon: IconName;
		soon?: boolean;
	}

	const mainNav: NavItem[] = [
		{ href: '/home', label: 'Today', icon: 'home' },
		{ href: '/classes', label: 'Classes', icon: 'classes' },
		{ href: '/attendance', label: 'Attendance', icon: 'attendance' },
		{ href: '/flextime', label: 'FlexTime', icon: 'flextime' }
	];
	const meItem: NavItem = { href: '/me', label: 'Me', icon: 'me' };
	const settingsItem: NavItem = { href: '/settings', label: 'Settings', icon: 'settings' };
	// Phones: five labelled items with Me in the center; Settings opens from Me, Due lives under Classes.
	const mobileNav: NavItem[] = [mainNav[0], mainNav[1], meItem, mainNav[2], mainNav[3]];

	const path = $derived(page.url.pathname);
	const notifyContext = $derived(notificationPromptContext(path));
	const collapsed = $derived(uiStore.sidebarCollapsed);
	const email = $derived(authStore.user?.email ?? '');
	const userName = $derived(email.split('@')[0]);

	// The student's name from StudentVUE for the profile link, read from the ID card's cached
	// profile. With no copy on this device it's fetched once: the server answers from the vault,
	// and only logs in to StudentVUE if it has never saved the profile (the same as opening Me).
	let svName = $state('');
	$effect(() => {
		const user = authStore.user;
		const persistent = authStore.persistent;
		// Without StudentVUE the server answers `available: false` and the plain label stays.
		if (!user) {
			svName = '';
			return;
		}
		const cached = readProfileCache(user.id, persistent);
		if (cached) {
			svName = formatStudentFullName(cached.profile.name);
			return;
		}
		const controller = new AbortController();
		getStudentProfile(false, controller.signal)
			.then((data) => {
				if (controller.signal.aborted || data.available !== true) return;
				writeProfileCache(user.id, persistent, data);
				svName = formatStudentFullName(data.name);
			})
			.catch(() => {
				// Keep the plain label; Me shows the error if the student opens it.
			});
		return () => controller.abort();
	});

	function isActive(href: string): boolean {
		return path === href || path.startsWith(href + '/');
	}

	function isMobileActive(href: string): boolean {
		if (href === '/me') return isActive('/me') || isActive('/settings');
		return isActive(href);
	}

	interface Crumb {
		label: string;
		href?: string;
		/** Class accent color shown as a dot. */
		accent?: string;
		/** The crumb opens a list of the other classes. */
		switcher?: boolean;
	}

	const classHref = (id: string) => `/classes/${encodeURIComponent(id)}`;

	/** The top bar's breadcrumb trail. A single crumb is simply the page's title. */
	const trail = $derived.by<Crumb[]>(() => {
		const id = page.params.id ?? '';
		const courses = studentVueStore.courses;
		const course = courses.find((c) => c.id === id);
		const classes: Crumb = { label: 'Classes', href: '/classes' };
		if (path.includes('/assignments/') || /\/classes\/[^/]+\/(materials|sv)\/[^/]+/.test(path)) {
			// A paired Classroom class lives on its StudentVUE class's page.
			const paired =
				course?.source === 'gc'
					? courses.find((c) => c.source === 'sv' && course.linked_course_ids?.includes(c.id))
					: undefined;
			const home = paired ?? course;
			return [
				classes,
				{ label: home?.name ?? 'Class', href: classHref(home?.id ?? id), accent: home && resolveClassColorVar(home.id, home.name, privacyStore.classColors) },
				{ label: uiStore.crumbLeaf ?? 'Assignment' }
			];
		}
		if (path === '/classes/due') return [classes, { label: 'Due' }];
		if (path.startsWith('/classes/')) {
			return [classes, { label: course?.name ?? 'Class', accent: course && resolveClassColorVar(course.id, course.name, privacyStore.classColors), switcher: true }];
		}
		if (path.startsWith('/classes')) return [{ label: 'Classes' }];
		if (path.startsWith('/attendance')) return [{ label: 'Attendance' }];
		if (path.startsWith('/settings/classroom')) {
			return [{ label: 'Settings', href: '/settings' }, { label: 'Google Classroom' }];
		}
		if (path.startsWith('/settings')) return [{ label: 'Settings' }];
		if (path.startsWith('/me')) return [{ label: 'Me' }];
		if (path.startsWith('/flextime')) return [{ label: 'FlexTime' }];
		if (path.startsWith('/home')) return [{ label: 'Today' }];
		return [{ label: 'Raven' }];
	});

	/** Class, assignment and Today pages have their own `<h1>`; elsewhere the last crumb is it. */
	const crumbIsHeading = $derived(
		(!path.startsWith('/classes/') || path === '/classes/due') && !path.startsWith('/home')
	);

	/** Every class that has its own card, for the breadcrumb switcher. */
	const switchable = $derived.by(() => {
		const all = studentVueStore.courses;
		const svIds = new Set(all.filter((c) => c.source === 'sv').map((c) => c.id));
		return all.filter(
			(c) => !c.hidden && !(c.source === 'gc' && c.linked_course_ids?.some((l) => svIds.has(l)))
		);
	});

	let switcherOpen = $state(false);
	let switcherEl = $state<HTMLElement | null>(null);
	let installHelp = $state(false);
	let shortcutsOpen = $state(false);
	const shortcutController = new ShortcutController();

	let sidebarPx = $state(0);
	let resizing = $state(false);

	function startResize(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		resizing = true;
	}

	function moveResize(event: PointerEvent) {
		// The sidebar starts at the window's left edge, so the pointer's x is the new width.
		if (resizing) uiStore.setSidebarWidth(event.clientX);
	}

	function endResize() {
		if (!resizing) return;
		resizing = false;
		uiStore.saveSidebarWidth();
	}

	function resetWidth() {
		uiStore.setSidebarWidth(null);
		uiStore.saveSidebarWidth();
	}

	function resizeKey(event: KeyboardEvent) {
		const next = {
			ArrowLeft: sidebarPx - 16,
			ArrowRight: sidebarPx + 16,
			Home: SIDEBAR_MIN,
			End: SIDEBAR_MAX
		}[event.key];
		if (next === undefined) return;
		event.preventDefault();
		uiStore.setSidebarWidth(next);
		uiStore.saveSidebarWidth();
	}

	function currentScrollKey(): string {
		return page.url.pathname + page.url.search;
	}

	// Scroll is saved only when leaving a page or hiding the tab (never per frame, so a
	// short skeleton page can't overwrite the real offset), and restored once, only on Back.
	function onWindowVisibilityChange() {
		if (typeof document === 'undefined') return;
		if (document.visibilityState === 'hidden') saveScroll(currentScrollKey(), window.scrollY);
	}

	beforeNavigate(({ from, to, type }) => {
		if (typeof window !== 'undefined' && from?.url) {
			saveScroll(from.url.pathname + from.url.search, window.scrollY);
		}
		if (type === 'popstate' && to?.url) markBackRestore(to.url.pathname + to.url.search);
		else clearBackRestore();
	});

	afterNavigate(() => {
		switcherOpen = false;
	});

	function onWindowClick(event: MouseEvent) {
		if (switcherOpen && switcherEl && !event.composedPath().includes(switcherEl)) switcherOpen = false;
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (switcherOpen && event.key === 'Escape') {
			switcherOpen = false;
			switcherEl?.querySelector('button')?.focus();
			return;
		}
		const openMenu = document.querySelector('[role="menu"]');
		if (openMenu) return;
		const openDialog = document.querySelector('dialog[open], [role="dialog"]');
		if (openDialog && !shortcutsOpen) return;

		const action = shortcutController.handleKeydown(event);
		if (!action) return;

		if (shortcutsOpen && action.type !== 'toggle-help') return;

		event.preventDefault();
		if (action.type === 'toggle-help') {
			shortcutsOpen = !shortcutsOpen;
		} else if (action.type === 'sync') {
			resolveSyncHandler(uiStore.pageFooter?.onSync, onSync)?.();
		} else if (action.type === 'navigate') {
			goto(action.path);
		} else if (action.type === 'focus-search') {
			const main = document.getElementById('main-content');
			const inputs = main?.querySelectorAll<HTMLInputElement>('input[type="search"], input[data-shortcut-search]') ?? [];
			focusSearchInput(inputs);
		}
	}

	async function install() {
		const prompt = uiStore.installPrompt;
		if (!prompt) {
			// Safari and Firefox can't be asked to install from a button.
			installHelp = true;
			return;
		}
		uiStore.installPrompt = null;
		await prompt.prompt();
	}

	/** The clock for ages ("Updated 3 min ago") and the rate-limit wait. */
	let now = $state(Date.now());
	let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

	/** Everything the sync control and the banners show comes from one derivation. */
	const snapshot = $derived.by(() => {
		const base = deriveSyncSnapshot({
			now,
			online,
			loaded: coursesLoaded,
			studentvue: {
				connected:
					lastSyncedAt !== null ||
					authStore.user?.verified_via === 'studentvue' ||
					studentVueStore.courses.some((c) => c.source === 'sv'),
				syncedAt: lastSyncedAt,
				syncing: syncing || studentVueStore.syncing,
				errorKind: studentVueStore.lastErrorKind,
				retryAfterSec: studentVueStore.retryAfterSec,
				errorAt: studentVueStore.lastErrorAt,
				needsAction: needsRelogin,
				cooling: syncCooling
			},
			classroom: {
				connected: classroomStore.connected,
				syncedAt: classroomStore.lastSyncedAt,
				syncing: classroomStore.syncing,
				errorKind: classroomStore.lastErrorKind,
				retryAfterSec: classroomStore.retryAfterSec,
				errorAt: classroomStore.lastErrorAt,
				needsAction: classroomNeedsSetup || classroomStore.needsSetup,
				cooling: classroomStore.cooling
			},
			workerPaused,
			syncResumed,
			mingaLoginRefused,
			flexTimeRefusal
		});
		const sourceLines = base.sources
			.filter((s) => s.connected)
			.map((s) => s.line.replace('Google Classroom:', 'Classroom:'));
		const parts = [...sourceLines];
		const activeIssue = base.issues.find((i) => i.severity === 'error' || i.severity === 'warning');
		if (activeIssue) {
			parts.push(activeIssue.title.replace(/\.$/, ''));
		}
		if (base.canSync) {
			parts.push('Click to sync now');
		}
		return {
			...base,
			tooltip: parts.length > 0 ? [parts.join(' · ')] : base.tooltip
		};
	});

	// Ages tick every 30 s; a rate-limit wait ticks every second so it clears on time.
	const waiting = $derived(snapshot.issues.some((i) => i.kind === 'rate_limited'));
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), waiting ? 1000 : 30_000);
		return () => clearInterval(timer);
	});

	// Sync freshness means nothing on settings, placeholders or a single assignment.
	const freshnessPage = $derived(
		!['/settings', '/home', '/flextime'].some((p) => path.startsWith(p)) && !path.includes('/assignments/')
	);
	/** Shown once: in the top bar on phones, in the footer on desktop. A page with its own footer syncs itself. */
	const own = $derived(uiStore.pageFooter);
	const controlShown = $derived(
		Boolean(own) || (freshnessPage && (snapshot.ageText !== '' || snapshot.syncing))
	);

	/** A page's own screen already says what its banner would. */
	const hideIssue = (issue: SyncIssue) => hidesIssue(path, issue);

	function dismissIssue(kind: SyncIssueKind) {
		if (kind === 'worker_resumed') onDismissSyncResumed?.();
	}
</script>

<svelte:window
	onclick={onWindowClick}
	onkeydown={onWindowKeydown}
	ononline={() => ((online = true), (now = Date.now()))}
	onoffline={() => ((online = false), (now = Date.now()))}
	onpagehide={() => saveScroll(currentScrollKey(), window.scrollY)}
/>

<svelte:document onvisibilitychange={onWindowVisibilityChange} />

{#snippet icon(name: IconName)}
	<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
		{#if name === 'home'}
			<path d="M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z" />
		{:else if name === 'due'}
			<path d="M9 6h10M9 12h10M9 18h10" />
			<path d="m4 6 1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
		{:else if name === 'classes'}
			<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v15H5.5A1.5 1.5 0 0 0 4 20.5z" />
			<path d="M4 20.5V5.5M8 8h7M8 11.5h5" />
		{:else if name === 'me'}
			<rect x="3.5" y="5" width="17" height="14" rx="2.5" />
			<circle cx="9.25" cy="10.75" r="2" />
			<path d="M6.25 15.75a3.2 3.2 0 0 1 6 0M14.25 10h3.5M14.25 13.5h2.5" />
		{:else if name === 'attendance'}
			<rect x="4" y="5" width="16" height="15" rx="2" />
			<path d="M4 9.5h16M8 3.5v3M16 3.5v3M9 14.5l2 2 4-4" />
		{:else if name === 'flextime'}
			<circle cx="12" cy="12" r="8.5" />
			<path d="M12 7.5V12l3 2" />
		{:else if name === 'install'}
			<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19.5h14" />
		{:else}
			<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
			<circle cx="12" cy="12" r="3" />
		{/if}
	</svg>
{/snippet}

{#snippet chevron(direction: 'left' | 'right' | 'down')}
	<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d={direction === 'left' ? 'm15 6-6 6 6 6' : direction === 'right' ? 'm9 6 6 6-6 6' : 'm6 9 6 6 6-6'} />
	</svg>
{/snippet}

{#snippet sidebarLink(item: NavItem)}
	{@const active = isActive(item.href)}
	<a
		href={item.href}
		class="nav-link"
		class:active
		aria-current={active ? 'page' : undefined}
		data-sveltekit-preload-data="hover"
		data-sveltekit-preload-code="viewport"
		title={collapsed ? item.label + (item.soon ? ' (coming soon)' : '') : undefined}
	>
		<span class="nav-icon">{@render icon(item.icon)}</span>
		<span class="nav-label">{item.label}</span>
		{#if item.soon}
			<span class="soon">Soon</span>
		{/if}
	</a>
{/snippet}

{#snippet crumbText(crumb: Crumb)}
	{#if crumb.accent}
		<span class="crumb-dot" style:background-color={crumb.accent} aria-hidden="true"></span>
	{/if}
	<span class="crumb-label">{crumb.label}</span>
{/snippet}

<div
	class="shell"
	class:collapsed
	class:resizing
	style:--sidebar-chosen={uiStore.sidebarWidth === null ? null : `${uiStore.sidebarWidth}px`}
>
	<aside class="sidebar" aria-label="Sidebar" bind:offsetWidth={sidebarPx}>
		<div class="sidebar-top">
			<div class="brand-row">
				<a href="/classes" class="brand" data-sveltekit-preload-data="hover" aria-label="Raven, go to classes">
					<RavenMark size={28} />
					<span class="brand-name nav-label">Raven</span>
				</a>
				<button
					type="button"
					class="collapse-btn"
					aria-expanded={!collapsed}
					aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					onclick={() => uiStore.toggleSidebar()}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<rect x="3.5" y="4.5" width="17" height="15" rx="2" />
						<path d={collapsed ? 'M9 4.5v15M13.5 9.5 16 12l-2.5 2.5' : 'M9 4.5v15M16 9.5 13.5 12l2.5 2.5'} />
					</svg>
				</button>
			</div>

			<nav aria-label="Primary">
				<ul class="nav-list">
					{#each mainNav as item (item.href)}
						<li>{@render sidebarLink(item)}</li>
					{/each}
				</ul>
			</nav>
		</div>

		<div class="sidebar-bottom">
			{#if !uiStore.installed}
				<button type="button" class="install-btn" title={collapsed ? 'Install app' : undefined} onclick={install}>
					<span class="nav-icon">{@render icon('install')}</span>
					<span class="nav-label">Install app</span>
				</button>
			{/if}
			{@render sidebarLink(settingsItem)}
			{#if email}
				<a href="/me" class="profile" data-sveltekit-preload-data="hover" title={email}>
					<span class="avatar" aria-hidden="true">{(svName || userName).charAt(0).toUpperCase()}</span>
					<span class="profile-text nav-label">
						<span class="profile-name">{svName || 'Me · ID card'}</span>
						<span class="profile-sub">{email}</span>
					</span>
				</a>
			{/if}
		</div>
	</aside>

	{#if !collapsed}
		<!-- A focusable separator is how ARIA describes a draggable divider. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			class="resizer"
			role="separator"
			aria-orientation="vertical"
			aria-label="Resize sidebar"
			aria-valuemin={SIDEBAR_MIN}
			aria-valuemax={SIDEBAR_MAX}
			aria-valuenow={sidebarPx}
			tabindex="0"
			title="Drag to resize. Double-click to reset."
			onpointerdown={startResize}
			onpointermove={moveResize}
			onpointerup={endResize}
			onpointercancel={endResize}
			onlostpointercapture={endResize}
			ondblclick={resetWidth}
			onkeydown={resizeKey}
		></div>
	{/if}

	<div class="column">
		<header class="topbar" class:topbar-pinned={Boolean(uiStore.pinnedGrade)}>
			<div class="topbar-left">
				{#if trail.length === 1}
					<a href="/classes" class="mobile-brand" data-sveltekit-preload-data="hover" aria-label="Raven, go to classes">
						<RavenMark size={26} />
					</a>
					{#if crumbIsHeading}
						<h1 class="topbar-title">{trail[0].label}</h1>
					{:else}
						<span class="topbar-title">{trail[0].label}</span>
					{/if}
				{:else}
					<nav class="crumbs" class:item-trail={trail.length === 3} aria-label="Breadcrumb">
						<ol>
							{#each trail as crumb, i (i)}
								{@const last = i === trail.length - 1}
								{@const parent = i === trail.length - 2}
								<li class:last class:parent class:first={i === 0}>
									{#if i > 0}<span class="sep">{@render chevron('right')}</span>{/if}
									{#if crumb.switcher}
										<div class="switcher" bind:this={switcherEl}>
											<button
												type="button"
												class="crumb switcher-btn"
												aria-expanded={switcherOpen}
												aria-current="page"
												onclick={() => (switcherOpen = !switcherOpen)}
											>
												{@render crumbText(crumb)}
												{@render chevron('down')}
												<span class="sr-only">, switch class</span>
											</button>
											{#if switcherOpen}
												<ul class="switcher-menu">
													{#each switchable as c (c.id)}
														<li>
															<a href={classHref(c.id)} data-sveltekit-preload-data="hover" aria-current={c.id === page.params.id ? 'page' : undefined}>
																<span class="crumb-dot" style:background-color={resolveClassColorVar(c.id, c.name, privacyStore.classColors)} aria-hidden="true"></span>
																<span>{c.name}</span>
															</a>
														</li>
													{/each}
												</ul>
											{/if}
										</div>
									{:else if crumb.href}
										<a href={crumb.href} class="crumb" data-sveltekit-preload-data="hover">
											{#if trail.length === 3 && parent}
												<span class="back-chev" aria-hidden="true">{@render chevron('left')}</span>
											{/if}
											{@render crumbText(crumb)}
										</a>
									{:else if crumbIsHeading}
										<h1 class="crumb current">{@render crumbText(crumb)}</h1>
									{:else}
										<span class="crumb current" aria-current="page">{@render crumbText(crumb)}</span>
									{/if}
								</li>
							{/each}
						</ol>
					</nav>
				{/if}
				{#if uiStore.pinnedGrade}
					{@const pg = uiStore.pinnedGrade}
					<div class="pinned-grade" role="group" aria-label="Class grade">
						<span class="pinned-dot" style:background-color={pg.accent} aria-hidden="true"></span>
						{#if pg.uncertain && pg.uncertainNotice}
							<span class="pinned-warn" transition:fade={{ duration: fadeDuration(180) }}>
								<InfoTip variant="warn" text={pg.uncertainNotice} label="Why Raven's calculation differs" />
							</span>
						{/if}
						{#if pg.hypoPrecision}
							<span class="type-label-md muted pinned-hypo-label">{whatIfLabel(Boolean(pg.uncertain))}</span>
						{/if}
						<NumberFlowGroup>
							<span class="pinned-val tabular-nums">
								<GradeValue value={`${pg.percent} ${pg.letter}`.trim()} ariaLabel="Reveal grade" revealedOverride={Boolean(pg.revealed)}>
									{#if pg.percentValue !== null && pg.percentValue !== undefined && Number.isFinite(pg.percentValue)}
										<NumberFlow
											value={pg.percentValue / 100}
											format={{
												style: 'percent',
												minimumFractionDigits: pg.hypoPrecision ? 3 : 0,
												maximumFractionDigits: pg.hypoPrecision ? 3 : 2
											}}
											suffix={pg.letter ? ` ${pg.letter}` : ''}
											spinTiming={GRADE_SPIN_TIMING}
											transformTiming={GRADE_TRANSFORM_TIMING}
											opacityTiming={GRADE_OPACITY_TIMING}
										/>
									{:else}
										{`${pg.percent} ${pg.letter}`.trim()}
									{/if}
								</GradeValue>
							</span>
							{#if pg.delta}
								<span class="pinned-delta tabular-nums {pg.deltaSign}">
									<GradeValue value={pg.delta} ariaLabel="Reveal what-if change" revealedOverride={Boolean(pg.revealed)}>
										{#if pg.deltaValue !== null && pg.deltaValue !== undefined && Number.isFinite(pg.deltaValue)}
											{#key pg.deltaSign}
												<NumberFlow
													value={pg.deltaValue / 100}
													format={{
														style: 'percent',
														signDisplay: 'exceptZero',
														maximumFractionDigits: 3
													}}
													spinTiming={GRADE_SPIN_TIMING}
													transformTiming={GRADE_TRANSFORM_TIMING}
													opacityTiming={GRADE_OPACITY_TIMING}
												/>
											{/key}
										{:else}
											{pg.delta}
										{/if}
									</GradeValue>
								</span>
							{/if}
						</NumberFlowGroup>
					</div>
				{/if}
			</div>

			<div class="topbar-right">
				{#if updateStore.state === 'ready'}
					<button type="button" class="update-ready" onclick={() => updateStore.applyNow()}>Update ready</button>
				{/if}
				{#if controlShown}
					<SyncStatus variant="control" placement="top" {snapshot} {now} {own} {onSync} />
				{/if}
				<NotificationBell />
			</div>
		</header>

		<SyncStatus variant="banners" {snapshot} {now} hide={hideIssue} {onSync} onDismiss={dismissIssue} />

		<main id="main-content" class="content" tabindex="-1">
			{#if notifyContext && !uiStore.nextStepsShown}
				<div class="notify-prompt-slot">
					<NotificationsControl variant="prompt" context={notifyContext} />
				</div>
			{/if}
			{@render children()}
		</main>

		<AppFooter {controlShown} {snapshot} {now} {own} {onSync} />
	</div>

	<nav class="bottom-nav" aria-label="Primary mobile">
		<ul>
			{#each mobileNav as item (item.href)}
				{@const active = isMobileActive(item.href)}
				<li>
					<a
						href={item.href}
						class:active
						aria-current={active ? 'page' : undefined}
						data-sveltekit-preload-data="hover"
						data-sveltekit-preload-code="viewport"
					>
						{@render icon(item.icon)}
						<span>{item.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</div>

{#if installHelp}
	<Modal title="Install Raven" width="narrow" onClose={() => (installHelp = false)}>
		<InstallHelp onInstalled={() => (installHelp = false)} />
	</Modal>
{/if}

{#if shortcutsOpen}
	<ShortcutsModal onClose={() => (shortcutsOpen = false)} />
{/if}

<style>
	.shell {
		--topbar-h: 48px;
		/* A share of the window, bounded so it works from 4:3 to widescreen, unless dragged. */
		--sidebar-w: min(var(--sidebar-chosen, clamp(208px, 15vw, 232px)), 35vw);
		min-height: 100dvh;
		background-color: var(--color-background);
	}

	.shell.collapsed {
		--sidebar-w: 60px;
	}

	.shell.resizing {
		cursor: col-resize;
		user-select: none;
	}

	.sidebar,
	.resizer {
		display: none;
	}

	.column {
		min-width: 0;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding-bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom));
	}

	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-height: var(--topbar-h);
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

	.pinned-grade {
		display: none;
	}

	@keyframes pinned-grade-jump {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes pinned-grade-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	.topbar-right {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
	}

	.update-ready {
		min-height: 32px;
		padding: 0 var(--space-sm);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-primary);
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
		transition-property: background-color;
		transition-duration: var(--duration-state);
		transition-timing-function: var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.update-ready:hover {
			background-color: var(--color-surface-container);
		}
	}

	@media (pointer: coarse) {
		.update-ready {
			min-height: 44px;
		}
	}

	.mobile-brand {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		text-decoration: none;
	}

	@media (pointer: coarse) {
		.mobile-brand {
			min-width: 44px;
			min-height: 44px;
			margin-left: -9px;
		}
	}

	.crumbs {
		flex: 1;
		min-width: 0;
	}

	.back-chev {
		display: none;
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	@media (max-width: 639px) {
		.crumbs.item-trail ol > li:not(.parent) {
			display: none;
		}

		.crumbs.item-trail ol > li.parent .sep {
			display: none;
		}

		.crumbs.item-trail ol > li.parent .back-chev {
			display: inline-flex;
		}

		.crumbs.item-trail ol > li.parent .crumb {
			font-family: var(--font-display);
			font-size: 15px;
			font-weight: 600;
			color: var(--color-on-surface);
		}
	}

	.crumbs ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		align-items: center;
		min-width: 0;
	}

	.crumbs ol > li {
		display: flex;
		align-items: center;
		flex: 0 1 auto;
		min-width: 0;
	}

	.crumbs ol > li.first {
		flex-shrink: 0;
	}

	.sep {
		display: inline-flex;
		flex-shrink: 0;
		padding: 0 6px;
		color: var(--color-on-surface-variant);
	}

	.crumb {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 36px;
		margin: 0;
		padding: 0 2px;
		border: none;
		background: transparent;
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		text-decoration: none;
	}

	a.crumb:hover {
		color: var(--color-on-surface);
	}

	.last .crumb {
		font-family: var(--font-display);
		font-size: 15px;
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.crumb-label {
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.crumb-dot {
		flex-shrink: 0;
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
	}

	.switcher {
		position: relative;
		display: flex;
		min-width: 0;
	}

	.switcher-btn {
		cursor: pointer;
	}

	.switcher-btn svg {
		flex-shrink: 0;
	}

	.switcher-menu {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 40;
		width: max-content;
		min-width: 200px;
		max-width: min(320px, 70vw);
		max-height: 60dvh;
		overflow-y: auto;
		list-style: none;
		margin: 0;
		padding: 4px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-popover);
	}

	.switcher-menu a {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 6px 10px;
		border-radius: var(--radius-sm);
		color: var(--color-on-surface);
		font-size: 14px;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	.switcher-menu a:hover,
	.switcher-menu a[aria-current='page'] {
		background-color: var(--color-menu-hover);
	}

	@media (pointer: coarse) {
		a.crumb,
		.switcher-btn {
			min-height: 44px;
			min-width: 44px;
		}

		.switcher-menu a {
			min-height: 44px;
		}
	}

	.topbar-title {
		margin: 0;
		min-width: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 700;
		line-height: 24px;
		color: var(--color-on-surface);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.content {
		flex: 1;
		width: 100%;
		min-width: 0;
		padding: var(--space-md);
	}

	.content:focus {
		outline: none;
	}

	.notify-prompt-slot:not(:empty) {
		margin-bottom: var(--space-md);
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
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
	}

	.bottom-nav a {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-width: 0;
		padding-inline: 2px;
		text-align: center;
		overflow-wrap: anywhere;
		min-height: 64px;
		color: var(--color-on-surface-variant);
		font-size: 11px;
		font-weight: 500;
		text-decoration: none;
		transition: color var(--duration-state) var(--ease-state);
	}

	.bottom-nav a {
		position: relative;
	}

	.bottom-nav a.active {
		color: var(--color-primary);
		font-weight: 600;
		background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
	}

	.bottom-nav a.active::before {
		content: '';
		position: absolute;
		top: 0;
		left: 50%;
		width: 28px;
		height: 3px;
		transform: translateX(-50%);
		border-radius: 0 0 var(--radius-full) var(--radius-full);
		background-color: var(--color-primary);
	}

	/* Desktop: collapsible left sidebar, thin top bar and status footer */
	@media (min-width: 1024px) {
		.bottom-nav,
		.mobile-brand {
			display: none;
		}

		.sidebar {
			position: fixed;
			top: 0;
			bottom: 0;
			left: 0;
			z-index: 25;
			width: var(--sidebar-w);
			display: flex;
			flex-direction: column;
			justify-content: space-between;
			gap: var(--space-md);
			padding: 10px;
			overflow-x: hidden;
			overflow-y: auto;
			background-color: var(--color-card);
			border-right: 1px solid var(--color-outline-variant);
		}

		/* Straddles the sidebar's edge. */
		.resizer {
			display: block;
			position: fixed;
			top: 0;
			bottom: 0;
			left: calc(var(--sidebar-w) - 4px);
			z-index: 26;
			width: 8px;
			cursor: col-resize;
			touch-action: none;
		}

		.resizer::after {
			content: '';
			position: absolute;
			top: 0;
			bottom: 0;
			left: 3px;
			width: 2px;
			background-color: transparent;
			transition: background-color var(--duration-state) var(--ease-state);
		}

		.resizer:hover::after,
		.resizer:focus-visible::after,
		.resizing .resizer::after {
			background-color: var(--color-primary);
		}

		.resizer:focus-visible {
			outline: none;
		}

		.sidebar-top {
			display: flex;
			flex-direction: column;
			gap: var(--space-md);
		}

		.sidebar-bottom {
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		.brand-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 4px;
		}

		.brand {
			display: inline-flex;
			align-items: center;
			gap: var(--space-sm);
			min-width: 0;
			padding: 2px 4px;
			text-decoration: none;
			color: var(--color-on-surface);
		}

		.brand-name {
			font-family: var(--font-display);
			font-size: 16px;
			font-weight: 600;
			line-height: 24px;
		}

		.collapse-btn {
			display: inline-flex;
			flex-shrink: 0;
			align-items: center;
			justify-content: center;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: var(--radius-md);
			background: transparent;
			color: var(--color-on-surface-variant);
			cursor: pointer;
		}

		.collapse-btn:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}

		.nav-list {
			list-style: none;
			margin: 0;
			padding: 0;
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		.nav-link,
		.install-btn {
			display: flex;
			align-items: center;
			gap: 9px;
			min-height: 36px;
			padding: 6px 10px;
			border-radius: var(--radius-md);
			color: var(--color-on-surface-variant);
			font-family: var(--font-sans);
			font-size: 14px;
			font-weight: 600;
			text-decoration: none;
			white-space: nowrap;
			transition:
				background-color var(--duration-state) var(--ease-state),
				color var(--duration-state) var(--ease-state),
				transform var(--duration-state) var(--ease-state);
		}

		.nav-link:active {
			transform: scale(var(--press-scale));
		}

		.nav-link[href='/settings'] .nav-icon {
			transition: transform var(--duration-state) var(--ease-state);
		}

		@media (hover: hover) and (pointer: fine) {
			.nav-link[href='/settings']:hover .nav-icon {
				transform: rotate(45deg);
			}
		}

		.nav-link[href='/settings']:focus-visible .nav-icon {
			transform: rotate(45deg);
		}

		.nav-link[href='/settings']:active .nav-icon {
			transform: rotate(90deg);
		}

		@media (prefers-reduced-motion: reduce) {
			.nav-link:active,
			.nav-link[href='/settings']:hover .nav-icon,
			.nav-link[href='/settings']:focus-visible .nav-icon,
			.nav-link[href='/settings']:active .nav-icon {
				transform: none;
			}
		}

		.install-btn {
			margin-bottom: 4px;
			border: 1px solid var(--color-outline-variant);
			background: transparent;
			color: var(--color-on-surface);
			cursor: pointer;
		}

		.nav-icon {
			display: inline-flex;
			flex-shrink: 0;
		}

		.soon {
			margin-left: auto;
			padding: 0 6px;
			border-radius: var(--radius-sm);
			background-color: var(--color-surface-container-high);
			font-size: 11px;
			font-weight: 500;
			line-height: 18px;
		}

		.nav-link:hover,
		.install-btn:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}

		.nav-link {
			position: relative;
			border: 1px solid transparent;
		}

		.nav-link.active {
			background-color: color-mix(in srgb, var(--color-primary) 16%, transparent);
			border-color: color-mix(in srgb, var(--color-primary) 24%, transparent);
			color: var(--color-primary);
			font-weight: 600;
		}

		.nav-link.active .nav-icon {
			color: var(--color-primary);
		}

		.profile {
			display: flex;
			align-items: center;
			gap: 8px;
			margin-top: 4px;
			padding: 6px;
			border: 1px solid var(--color-outline-variant);
			border-radius: var(--radius-md);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.profile:hover {
			border-color: var(--color-outline);
		}

		.avatar {
			display: inline-grid;
			place-items: center;
			flex-shrink: 0;
			width: 28px;
			height: 28px;
			border-radius: var(--radius-full);
			background-color: var(--color-surface-container-high);
			font-size: 13px;
			font-weight: 600;
		}

		.profile-text {
			display: flex;
			flex-direction: column;
			min-width: 0;
		}

		.profile-name,
		.profile-sub {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.profile-name {
			font-size: 13px;
			font-weight: 600;
			line-height: 17px;
		}

		.profile-sub {
			font-size: 11px;
			line-height: 15px;
			color: var(--color-on-surface-variant);
		}

		/* Collapsed: an icon rail. Labels stay in the accessibility tree. */
		.collapsed .sidebar {
			padding-inline: 8px;
		}

		.collapsed .brand-row {
			flex-direction: column;
		}

		.collapsed .nav-label,
		.collapsed .soon {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.collapsed .nav-link,
		.collapsed .install-btn {
			justify-content: center;
			padding-inline: 0;
		}

		.collapsed .profile {
			justify-content: center;
			padding: 6px 0;
		}

		.column {
			margin-left: var(--sidebar-w);
			padding-bottom: 0;
		}

		.topbar {
			padding: 0 var(--space-lg);
			min-height: 60px;
		}

		.topbar-pinned {
			border-bottom-color: color-mix(in srgb, var(--color-primary) 28%, var(--color-outline-variant));
			box-shadow: var(--shadow-floating);
		}

		@media (prefers-reduced-motion: no-preference) {
			.topbar {
				transition:
					border-bottom-color var(--duration-enter, 200ms) var(--ease-enter, ease-out),
					box-shadow var(--duration-enter, 200ms) var(--ease-enter, ease-out);
			}
		}

		.pinned-grade {
			display: inline-flex;
			flex-shrink: 0;
			align-items: center;
			gap: var(--space-sm);
			padding: var(--space-xs) var(--space-md);
			font-family: var(--font-display, var(--font-sans));
			font-size: 18px;
			font-weight: 700;
			color: var(--color-on-surface);
			background-color: var(--color-surface-container, var(--color-background));
			border: 1px solid var(--color-outline-variant);
			border-radius: var(--radius-full);
			animation: pinned-grade-jump var(--duration-enter) var(--ease-enter) both;
		}

		.pinned-dot {
			width: 10px;
			height: 10px;
			border-radius: var(--radius-full);
		}

		.pinned-warn {
			display: inline-flex;
			align-items: center;
			flex-shrink: 0;
		}

		.pinned-hypo-label {
			flex-shrink: 0;
			white-space: nowrap;
		}

		.pinned-delta {
			padding: 2px var(--space-sm);
			font-family: var(--font-sans);
			font-size: 13px;
			font-weight: 700;
			border-radius: var(--radius-full);
			color: var(--color-on-surface-variant);
		}

		.pinned-delta.up {
			color: var(--color-delta-up);
			background-color: var(--color-delta-up-bg);
		}

		.pinned-delta.down {
			color: var(--color-delta-down);
			background-color: var(--color-delta-down-bg);
		}

		@media (prefers-reduced-motion: reduce) {
			.pinned-grade {
				animation: pinned-grade-fade var(--duration-enter) var(--ease-state) both;
			}
		}

		.content {
			padding: var(--space-lg);
		}

		.notify-prompt-slot:not(:empty) {
			margin-bottom: var(--space-lg);
		}
	}
</style>
