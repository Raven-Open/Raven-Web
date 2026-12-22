<script lang="ts">
	import { onMount } from 'svelte';
	import type { Snippet } from 'svelte';
	import { afterNavigate, goto, onNavigate } from '$app/navigation';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import {
		canRenderShellEarly,
		decideSessionAction,
		errorMessage,
		goToLogin,
		redirectIfUnauthorized,
		type SessionCheck
	} from '$lib/auth/guard';
	import { readLastUser } from '$lib/auth/lastUser';
	import { applyAppBadge, countDueAndMissing, formatBadgedTitle } from '$lib/pwa/badge';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { transitionNameFromHref } from '$lib/styles/classColors';
	import { getClassroomStatus } from '$lib/api/classroom';
	import { todayStore } from '$lib/stores/today.svelte';
	import { onboardingResumePath } from '$lib/onboarding/resume';
	import AppShell from '$lib/components/AppShell.svelte';
	import UndoToast from '$lib/components/UndoToast.svelte';
	import PairClassesModal from '$lib/components/matching/PairClassesModal.svelte';
	import '$lib/styles/app.css';

	let { children }: { children: Snippet } = $props();

	function getRouteKind(
		pathname: string | undefined
	): 'classes-list' | 'class-detail' | 'item-detail' | 'item-list' | null {
		if (!pathname) return null;
		if (pathname === '/classes') return 'classes-list';
		if (pathname === '/home' || pathname === '/classes/due') return 'item-list';
		if (/^\/classes\/[^/]+\/(assignments|materials|sv)\/[^/]+/.test(pathname)) return 'item-detail';
		if (/^\/classes\/[^/]+\/?$/.test(pathname)) return 'class-detail';
		return null;
	}

	let transitionStarted = false;

	onNavigate((navigation) => {
		transitionStarted = false;
		if (navigation.type === 'goto') {
			uiStore.clearTitleTransition();
			return;
		}
		if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') {
			uiStore.clearTitleTransition();
			return;
		}
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			uiStore.clearTitleTransition();
			return;
		}

		const fromKind = getRouteKind(navigation.from?.url.pathname);
		const toKind = getRouteKind(navigation.to?.url.pathname);
		if (!fromKind || !toKind || fromKind === toKind) {
			uiStore.clearTitleTransition();
			return;
		}

		const isClassToggle =
			(fromKind === 'classes-list' && toKind === 'class-detail') ||
			(fromKind === 'class-detail' && toKind === 'classes-list');
		const isItemTransition =
			(toKind === 'item-detail' &&
				(fromKind === 'classes-list' || fromKind === 'class-detail' || fromKind === 'item-list')) ||
			(fromKind === 'item-detail' &&
				(toKind === 'classes-list' || toKind === 'class-detail' || toKind === 'item-list'));
		if (!isClassToggle && !isItemTransition) {
			uiStore.clearTitleTransition();
			return;
		}

		if (fromKind === 'item-detail') {
			uiStore.armTitleTransition(transitionNameFromHref(navigation.from?.url.pathname));
		}

		transitionStarted = true;
		return new Promise((resolve) => {
			const transition = document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
			transition.finished.finally(() => {
				uiStore.clearTitleTransition();
			});
		});
	});

	/** The student is known (from this session or this device's hint) and their stores are open. */
	let ready = $state(false);
	/** The shell may show before the server answers, unless unfinished onboarding is about to move the student on. */
	function earlyUserId(hint = readLastUser()): string | null {
		const known = authStore.user;
		if (known) return known.onboarding_completed === false ? null : known.id;
		return canRenderShellEarly(hint) ? (hint?.userId ?? null) : null;
	}

	/** The app frame is on screen. False only while an unfinished onboarding is being resumed. */
	let showShell = $state(earlyUserId() !== null || (authStore.user === null && canRenderShellEarly(readLastUser())));
	/** The server could not be asked and nothing is known about this device. */
	let sessionNotice = $state<string | null>(null);
	let classroomNeedsSetup = $state(false);
	/** Whose data the open stores hold. Pages remount when it changes (account switch). */
	let openedFor = $state<string | null>(null);
	/** The server has answered about this session since the page loaded. */
	let confirmed = false;
	let confirming = false;

	/** Badge count from the merged `/today` store when loaded; falls back to course counts. */
	const todayBadgeCount = $derived(
		typeof todayStore.data?.badge_count === 'number' && Number.isFinite(todayStore.data.badge_count)
			? todayStore.data.badge_count
			: null
	);

	const badgeCount = $derived(
		ready && openedFor !== null
			? (todayBadgeCount ?? countDueAndMissing(studentVueStore.courses))
			: 0
	);

	async function syncAppBadge(count: number) {
		const usedNative = await applyAppBadge(count);
		if (typeof document !== 'undefined') {
			document.title = formatBadgedTitle(document.title, usedNative ? 0 : count);
		}
	}

	$effect(() => {
		void syncAppBadge(badgeCount);
	});

	async function checkClassroom() {
		try {
			const status = await getClassroomStatus();
			classroomNeedsSetup = status.needs_setup === true;
			classroomStore.setStatus(status);
			void classroomStore.autoSyncIfStale();
		} catch {
			// Only decides about the notice and syncing; the Classroom pages report their own errors.
		}
	}

	let lastPrefsRefreshAt = 0;
	const PREFS_REFRESH_MS = 15_000;

	function refreshPrefsQuietly() {
		if (!ready || !confirmed) return;
		const now = Date.now();
		if (now - lastPrefsRefreshAt < PREFS_REFRESH_MS) return;
		lastPrefsRefreshAt = now;
		void authStore.refreshMe().catch(() => {});
	}

	function autoSync() {
		void studentVueStore.autoSyncIfStale();
		void classroomStore.autoSyncIfStale();
		refreshPrefsQuietly();
	}

	/** Each source honors its own cooldown, and a paused StudentVUE doesn't hold up Classroom. */
	function syncNow() {
		void studentVueStore.manualSync();
		void classroomStore.manualSync();
	}

	/** Opens the device caches before any page renders, so each can show what's cached. */
	function openStores(userId: string) {
		openedFor = userId;
		sessionNotice = null;
		showShell = true;
		classroomStore.open(userId);
		studentVueStore.open(userId, authStore.persistent);
		ready = true;
		void loadData();
	}

	async function loadData() {
		void checkClassroom();
		void todayStore.load();
		try {
			await studentVueStore.refresh();
			// Automatically pull fresh StudentVUE data when never synced or stale.
			void studentVueStore.autoSyncIfStale();
		} catch (err) {
			// Only a real 401 leaves; offline and server errors keep what is on screen.
			await redirectIfUnauthorized(err);
		}
	}

	/** Asks the server who is signed in, without holding up the screen. */
	async function confirmSession(hint = readLastUser()) {
		if (confirming) return;
		confirming = true;
		try {
			let check: SessionCheck;
			try {
				const user = authStore.user ?? (await authStore.refreshMe());
				check = user
					? { kind: 'user', userId: user.id, onboardingCompleted: user.onboarding_completed !== false }
					: { kind: 'unauthorized' };
			} catch (err) {
				check = { kind: 'failed', err };
			}
			const action = decideSessionAction(check, hint);
			if (check.kind === 'failed' && action.type === 'keep') {
				// Offline or a server error: nothing changes. With nothing known, say so and offer a retry.
				if (!ready) sessionNotice = errorMessage(check.err, 'Unable to reach the Raven server.');
				return;
			}
			confirmed = true;
			switch (action.type) {
				case 'login':
					ready = false;
					openedFor = null;
					todayStore.reset();
					void syncAppBadge(0);
					authStore.setUser(null);
					await goToLogin();
					return;
				case 'onboarding':
					ready = false;
					showShell = false;
					try {
						await goto(await onboardingResumePath(), { replaceState: true });
					} catch (err) {
						if (!(await redirectIfUnauthorized(err))) sessionNotice = errorMessage(err, 'Unable to reach the Raven server.');
					}
					return;
				case 'switch':
					// The auth store already threw the other account's hint and cache out.
					todayStore.reset();
					openStores(action.userId);
					return;
				case 'keep':
					if (check.kind === 'user' && (!ready || openedFor !== check.userId)) openStores(check.userId);
					// The profile is in: if "Keep me logged in" differs from the device hint, move or drop the cache now.
					else if (check.kind === 'user') studentVueStore.open(check.userId, authStore.persistent);
					return;
			}
		} finally {
			confirming = false;
		}
	}

	function boot() {
		sessionNotice = null;
		const hint = readLastUser();
		const userId = earlyUserId(hint);
		// A returning student sees the shell and cached data at once.
		if (userId && !ready) openStores(userId);
		void confirmSession(hint);
	}

	onMount(() => {
		boot();
		const onVisible = () => {
			if (document.visibilityState !== 'visible') return;
			if (ready) autoSync();
			if (!confirmed) void confirmSession();
		};
		const onOnline = () => {
			if (!confirmed) void confirmSession();
		};
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('online', onOnline);
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible' && ready) autoSync();
		}, 60_000);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('online', onOnline);
			clearInterval(timer);
		};
	});

	afterNavigate(() => {
		if (!transitionStarted) {
			uiStore.clearTitleTransition();
		}
		transitionStarted = false;
		// A link inside the modal leaves the page, so the modal goes with it. Coming from
		// Classroom setup, it opens instead.
		uiStore.pairOpen = uiStore.pairNext;
		uiStore.pairNext = false;
		// Drop the notice once the student has set Classroom up again.
		if (classroomNeedsSetup) void checkClassroom();
		void syncAppBadge(badgeCount);
	});
</script>

{#snippet retry()}
	{#if sessionNotice}
		<div class="card stack boot-card">
			<div class="alert-error" role="alert">{sessionNotice}</div>
			<div class="boot-actions">
				<button type="button" class="btn btn-primary" onclick={boot}>Try again</button>
				<a href="/welcome" class="btn btn-secondary">Go to welcome</a>
			</div>
		</div>
	{/if}
{/snippet}

{#if showShell}
	<AppShell
		lastSyncedAt={studentVueStore.lastSyncedAt}
		syncing={studentVueStore.syncing}
		syncCooling={studentVueStore.cooling}
		coursesLoaded={studentVueStore.loaded || studentVueStore.hasCachedData}
		needsRelogin={studentVueStore.workerNeedsRelogin}
		{classroomNeedsSetup}
		syncResumed={authStore.syncResumed}
		onDismissSyncResumed={() => (authStore.syncResumed = false)}
		onSync={syncNow}
	>
		{#if ready}
			{#key openedFor}
				{@render children()}
			{/key}
		{:else}
			{@render retry()}
		{/if}
	</AppShell>
	<UndoToast />
	{#if ready && uiStore.pairOpen}
		<PairClassesModal onClose={() => (uiStore.pairOpen = false)} />
	{/if}
{:else}
	<main id="main-content" class="boot" tabindex="-1">
		{@render retry()}
	</main>
{/if}

<style>
	.boot {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: var(--page-margin);
	}

	.boot-card {
		max-width: 420px;
	}

	.boot-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.boot:focus {
		outline: none;
	}
</style>
