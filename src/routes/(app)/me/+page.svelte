<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { getStudentProfile, type StudentProfileResponse } from '$lib/api/profile';
	import { userError } from '$lib/auth/guard';
	import { code128SvgPaths } from '$lib/barcode/code128';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { readLastUser } from '$lib/auth/lastUser';
	import { createWakeLockController } from '$lib/pwa/wakeLock';
	import { authStore } from '$lib/stores/auth.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { readProfileCache, writeProfileCache } from '$lib/studentvue/profileCache';
	import { formatStudentFullName } from '$lib/studentvue/nameFormat';

	const userId = $derived(authStore.user?.id ?? '');
	const email = $derived(authStore.user?.email ?? '');
	const persistent = $derived(authStore.persistent);

	const lastUser = authStore.user ? null : readLastUser();
	const initialUserId = authStore.user?.id ?? lastUser?.userId ?? '';
	const initialPersistent = authStore.user ? authStore.persistent : (lastUser?.persistent ?? false);
	const initialEntry = initialUserId ? readProfileCache(initialUserId, initialPersistent) : null;
	const initialCached = initialEntry?.profile.available === true ? initialEntry : null;

	let profile = $state<StudentProfileResponse | null>(initialCached?.profile ?? null);
	let cachedAt = $state<number | null>(initialCached?.cachedAt ?? null);
	let loading = $state(false);
	let refreshing = $state(false);
	let error = $state<string | null>(null);
	let photoFailed = $state(false);
	let barcodeSheetOpen = $state(false);
	let barcodeDialogEl = $state<HTMLDialogElement | null>(null);
	let barcodeTriggerEl = $state<HTMLButtonElement | null>(null);
	let hydratedForUser = '';
	let activeController: AbortController | null = null;
	const wakeLock = createWakeLockController();

	async function openBarcodeSheet(): Promise<void> {
		if (!barcode || !studentId) return;
		barcodeSheetOpen = true;
		await tick();
		if (barcodeDialogEl && !barcodeDialogEl.open) {
			barcodeDialogEl.showModal();
		}
		await wakeLock.acquire();
	}

	function closeBarcodeSheet(): void {
		if (!barcodeSheetOpen && !barcodeDialogEl?.open) return;
		if (barcodeDialogEl?.open) barcodeDialogEl.close();
		barcodeSheetOpen = false;
		void wakeLock.release();
		barcodeTriggerEl?.focus();
	}

	function onBarcodeSheetCancel(event: Event): void {
		event.preventDefault();
		closeBarcodeSheet();
	}

	function onVisibilityChange(): void {
		if (barcodeSheetOpen) void wakeLock.handleVisibilityChange();
	}

	const displayName = $derived.by(() => {
		const fromProfile = formatStudentFullName(profile?.name);
		if (fromProfile) return fromProfile;
		const local = email.split('@')[0]?.trim();
		return local || 'Student';
	});

	const initials = $derived.by(() => {
		const parts = displayName.split(/\s+/).filter(Boolean);
		if (parts.length >= 2) {
			return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
		}
		return displayName.slice(0, 2).toUpperCase();
	});

	const metaLine = $derived.by(() => {
		const bits: string[] = [];
		const grade = profile?.grade?.trim();
		if (grade) bits.push(/^grade\b/i.test(grade) ? grade : `Grade ${grade}`);
		const school = profile?.school?.trim();
		if (school) bits.push(school);
		if (bits.length > 0) return bits.join(' · ');
		return email || null;
	});

	const studentId = $derived(profile?.student_id?.trim() || null);
	const barcode = $derived(studentId ? code128SvgPaths(studentId) : null);
	const showPhoto = $derived(Boolean(profile?.photo_data_url) && !photoFailed);
	const syncedIso = $derived(cachedAt !== null ? new Date(cachedAt).toISOString() : null);

	async function loadProfile(refresh: boolean): Promise<void> {
		if (!userId) return;
		activeController?.abort();
		const controller = new AbortController();
		activeController = controller;

		const hasSaved = profile !== null;
		if (refresh || hasSaved) refreshing = true;
		else loading = true;
		error = null;

		try {
			const data = await getStudentProfile(refresh, controller.signal);
			if (controller.signal.aborted) return;
			if (data.available === true) {
				const now = Date.now();
				profile = data;
				photoFailed = false;
				cachedAt = now;
				writeProfileCache(userId, persistent, data, undefined, now);
			} else if (!hasSaved) {
				profile = data;
				photoFailed = false;
				cachedAt = null;
			} else {
				uiStore.showStaleToast("Couldn't refresh your ID — showing saved copy.");
			}
		} catch (err) {
			if (controller.signal.aborted) return;
			if (hasSaved) {
				uiStore.showStaleToast("Couldn't refresh your ID — showing saved copy.");
			} else {
				error = userError(err, "Couldn't load your student ID. Try again.");
			}
		} finally {
			if (activeController === controller) {
				activeController = null;
				loading = false;
				refreshing = false;
			}
		}
	}

	function handleRefresh(): void {
		if (refreshing || loading) return;
		void loadProfile(true);
	}

	// Hydrate immediately from cache when the signed-in user is known, then fetch only if uncached.
	$effect(() => {
		const id = userId;
		if (!id || id === hydratedForUser) return;
		hydratedForUser = id;

		const cached = readProfileCache(id, persistent);
		if (cached && cached.profile.available === true) {
			profile = cached.profile;
			cachedAt = cached.cachedAt;
			photoFailed = false;
			error = null;
			loading = false;
		} else {
			void loadProfile(false);
		}
	});

	// Wire the page's refresh action into the shared top-bar / footer SyncStatus control.
	$effect(() => {
		uiStore.pageFooter = {
			note: '',
			syncedAt: syncedIso,
			syncing: refreshing || loading,
			onSync: handleRefresh
		};
	});

	onDestroy(() => {
		activeController?.abort();
		void wakeLock.release();
		uiStore.pageFooter = null;
	});
</script>

<svelte:document onvisibilitychange={onVisibilityChange} />

<svelte:head>
	<title>Me — Raven</title>
</svelte:head>

<div class="me-page">
	<div class="id-stack">
		<section class="identity" aria-label="Student profile">
			{#if loading && !profile}
				<div class="avatar-skeleton" aria-hidden="true"></div>
				<div class="name-skeleton">
					<Skeleton variant="line" count={1} label="Loading student ID" />
				</div>
				<div class="meta-skeleton">
					<Skeleton variant="line" count={1} label="Loading school details" />
				</div>
			{:else}
				<div class="photo-frame">
					{#if showPhoto && profile?.photo_data_url}
						<img
							src={profile.photo_data_url}
							alt={`Photo of ${displayName}`}
							class="student-photo"
							onerror={() => (photoFailed = true)}
						/>
					{:else}
						<span class="initials-fallback" aria-hidden="true">{initials}</span>
					{/if}
				</div>
				<h2 class="student-name">{displayName}</h2>
				{#if metaLine}
					<p class="student-meta">{metaLine}</p>
				{/if}
			{/if}
		</section>

		{#if error && !profile}
			<div class="error-card" role="alert">
				<p>{error}</p>
				<button type="button" class="retry-btn" onclick={() => loadProfile(false)}>Try again</button>
			</div>
		{:else}
			<section class="barcode-card" aria-label="Student ID barcode">
				{#if loading && !profile}
					<div class="barcode-skeleton" aria-hidden="true"></div>
					<span class="barcode-id-skeleton" aria-hidden="true"></span>
				{:else if barcode && studentId}
					<button
						bind:this={barcodeTriggerEl}
						type="button"
						class="barcode-trigger"
						aria-label={`Expand barcode for student ID ${studentId}`}
						onclick={() => void openBarcodeSheet()}
					>
						<svg
							class="barcode-svg"
							viewBox={`0 0 ${barcode.viewBoxWidth} 40`}
							preserveAspectRatio="xMidYMid meet"
							aria-hidden="true"
							focusable="false"
						>
							<rect x="0" y="0" width={barcode.viewBoxWidth} height="40" fill="#FFFFFF" />
							{#each barcode.rects as rect (rect.x)}
								<rect x={rect.x} y="0" width={rect.width} height="40" fill="#000000" />
							{/each}
						</svg>
						<span class="student-id">{studentId}</span>
						<span class="barcode-expand-hint" aria-hidden="true">
							<svg
								viewBox="0 0 24 24"
								width="14"
								height="14"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								focusable="false"
							>
								<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
							</svg>
							<span>Tap to enlarge</span>
						</span>
					</button>
				{:else if studentId}
					<p class="student-id">{studentId}</p>
					<p class="barcode-empty">Barcode unavailable for this ID format.</p>
				{:else if profile?.available === false}
					<div class="barcode-connect">
						<p class="barcode-empty">Connect StudentVUE to show your school ID.</p>
						<a
							href="/settings/studentvue"
							class="btn btn-primary"
							data-sveltekit-preload-data="hover"
						>
							Connect StudentVUE
						</a>
					</div>
				{:else}
					<p class="barcode-empty">Student ID not available yet.</p>
				{/if}
			</section>
		{/if}

		{#if barcodeSheetOpen && barcode && studentId}
			<dialog
				bind:this={barcodeDialogEl}
				class="barcode-sheet"
				aria-label={`Full-screen barcode for student ID ${studentId}`}
				oncancel={onBarcodeSheetCancel}
				onclick={closeBarcodeSheet}
			>
				<button
					type="button"
					class="barcode-sheet-close"
					aria-label="Close barcode"
					onclick={(e) => {
						e.stopPropagation();
						closeBarcodeSheet();
					}}
				>
					<svg
						viewBox="0 0 24 24"
						width="24"
						height="24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						aria-hidden="true"
						focusable="false"
					>
						<path d="M6 6l12 12M18 6L6 18" />
					</svg>
				</button>
				<div class="barcode-sheet-body">
					<svg
						class="barcode-sheet-svg"
						viewBox={`0 0 ${barcode.viewBoxWidth} 40`}
						preserveAspectRatio="xMidYMid meet"
						role="img"
						aria-label={`Code 128 barcode for student ID ${studentId}`}
					>
						<rect x="0" y="0" width={barcode.viewBoxWidth} height="40" fill="#FFFFFF" />
						{#each barcode.rects as rect (rect.x)}
							<rect x={rect.x} y="0" width={rect.width} height="40" fill="#000000" />
						{/each}
					</svg>
					<p class="barcode-sheet-id">{studentId}</p>
				</div>
			</dialog>
		{/if}

		<a href="/settings" class="settings-bar" data-sveltekit-preload-data="hover">
			<span class="settings-bar-left">
				<svg
					class="settings-gear"
					viewBox="0 0 24 24"
					width="20"
					height="20"
					fill="none"
					stroke="currentColor"
					stroke-width="1.75"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					focusable="false"
				>
					<path
						d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
					/>
					<circle cx="12" cy="12" r="3" />
				</svg>
				<span>Settings</span>
			</span>
			<svg
				class="chevron"
				viewBox="0 0 24 24"
				width="18"
				height="18"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				focusable="false"
			>
				<path d="m9 6 6 6-6 6" />
			</svg>
		</a>
	</div>
</div>

<style>
	.me-page {
		width: 100%;
		padding-block: var(--space-sm) var(--space-lg);
	}

	.id-stack {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-lg);
		width: 100%;
		max-width: 440px;
		margin-inline: auto;
	}

	.identity {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: var(--space-xs);
		width: 100%;
	}

	.photo-frame {
		display: grid;
		place-items: center;
		width: 112px;
		min-height: 136px;
		aspect-ratio: 112 / 136;
		margin-bottom: var(--space-sm);
		overflow: hidden;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-xl);
		background-color: var(--color-surface-container-high);
	}

	.student-photo {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: center top;
		display: block;
	}

	.initials-fallback {
		font-family: var(--font-display);
		font-size: 32px;
		font-weight: 700;
		color: var(--color-on-surface-variant);
		letter-spacing: -0.02em;
	}

	.student-name {
		width: 100%;
		margin: 0;
		font-family: var(--font-display);
		font-size: 24px;
		font-weight: 700;
		line-height: 1.2;
		color: var(--color-on-surface);
		text-wrap: balance;
		overflow-wrap: anywhere;
	}

	.student-meta {
		margin: 0;
		font-size: 14px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.avatar-skeleton {
		width: 112px;
		min-height: 136px;
		aspect-ratio: 112 / 136;
		margin-bottom: var(--space-sm);
		border-radius: var(--radius-xl);
		background-color: var(--color-surface-container-high);
	}

	.name-skeleton {
		width: 180px;
	}

	.meta-skeleton {
		width: 220px;
	}

	/* Pure white surface even in dark mode so optical ID scanners can read the barcode. */
	.barcode-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-compact);
		width: 100%;
		min-height: 136px;
		padding: var(--space-lg) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: #ffffff;
		color: #0d0d0f;
	}

	.barcode-trigger {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-compact);
		width: 100%;
		min-height: 44px;
		padding: 0;
		border: none;
		border-radius: var(--radius-md);
		background: transparent;
		color: #0d0d0f;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.barcode-trigger:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 6px;
	}

	.barcode-svg {
		display: block;
		width: 100%;
		max-width: 340px;
		height: auto;
		min-height: 64px;
	}

	.barcode-expand-hint {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 500;
		line-height: 1.25;
		color: #4d4f5e;
	}

	.barcode-connect {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-compact);
	}

	.barcode-sheet {
		position: fixed;
		inset: 0;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		padding:
			max(var(--space-md), var(--safe-top))
			max(var(--space-md), var(--safe-right))
			max(var(--space-md), var(--safe-bottom))
			max(var(--space-md), var(--safe-left));
		border: none;
		background-color: #ffffff;
		color: #0d0d0f;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.barcode-sheet::backdrop {
		background-color: #ffffff;
	}

	.barcode-sheet-close {
		position: absolute;
		top: max(var(--space-md), var(--safe-top));
		right: max(var(--space-md), var(--safe-right));
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		border: 1px solid #b4b5c4;
		border-radius: var(--radius-md);
		background-color: #ffffff;
		color: #0d0d0f;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.barcode-sheet-close:focus-visible {
		outline: 2px solid #252b40;
		outline-offset: 2px;
	}

	.barcode-sheet-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-md);
		width: 100%;
		padding-inline: var(--space-xs);
	}

	.barcode-sheet-svg {
		display: block;
		width: 100%;
		max-width: min(100%, 960px);
		height: auto;
		max-height: 60dvh;
	}

	.barcode-sheet-id {
		margin: 0;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(22px, 5vw, 32px);
		font-weight: 600;
		letter-spacing: 0.1em;
		line-height: 1.2;
		color: #0d0d0f;
	}

	.student-id {
		margin: 0;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 18px;
		font-weight: 600;
		letter-spacing: 0.08em;
		line-height: 1.25;
		color: #0d0d0f;
	}

	.barcode-empty {
		margin: 0;
		font-size: 14px;
		line-height: 1.4;
		text-align: center;
		color: #4d4f5e;
	}

	.barcode-skeleton {
		width: 100%;
		max-width: 300px;
		min-height: 64px;
		border-radius: var(--radius-sm);
		background-color: #ece7e6;
	}

	.barcode-id-skeleton {
		width: 112px;
		height: 18px;
		border-radius: var(--radius-sm);
		background-color: #ece7e6;
	}

	.error-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-compact);
		width: 100%;
		padding: var(--space-lg) var(--space-md);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-lg);
		background-color: var(--color-error-container);
		color: var(--color-on-error-container);
		text-align: center;
		font-size: 14px;
	}

	.error-card p {
		margin: 0;
	}

	.retry-btn {
		min-height: 44px;
		padding: 0 var(--space-md);
		border: 1px solid var(--color-outline);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
	}

	.settings-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		width: 100%;
		min-height: 52px;
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 15px;
		font-weight: 600;
		text-decoration: none;
		transition:
			transform var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state);
	}

	.settings-bar-left {
		display: inline-flex;
		align-items: center;
		gap: var(--space-compact);
		min-width: 0;
	}

	.chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	.settings-gear {
		flex-shrink: 0;
	}

	.settings-bar:active {
		transform: scale(var(--press-scale));
	}

	.settings-bar:focus-visible,
	.retry-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.barcode-card:has(.barcode-trigger:hover) {
			border-color: var(--color-outline);
		}

		.settings-bar:hover {
			border-color: var(--color-outline);
		}
	}

	/* Desktop already has Settings in the sidebar. */
	@media (min-width: 1024px) {
		.settings-bar {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.settings-bar {
			transition: none;
		}

		.settings-bar:active {
			transform: none;
		}
	}
</style>
