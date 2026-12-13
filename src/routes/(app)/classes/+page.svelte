<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore as store } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import CardMenu from '$lib/components/CardMenu.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar, classIcon, type ClassIcon } from '$lib/classes/accent';
	import { formatPercent } from '$lib/format';
	import type { CourseListItem } from '$lib/api/studentvue';
	import { refreshClassroomCourses } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import FilterMenu from '$lib/components/FilterMenu.svelte';
	import NextSteps from '$lib/components/NextSteps.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ClassroomSetupCard from '$lib/components/classroom/ClassroomSetupCard.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { onMount } from 'svelte';

	/** Apps Script needs a computer, so the setup prompt is for desktop widths only. */
	let desktop = $state(false);
	onMount(() => {
		const query = window.matchMedia('(min-width: 768px)');
		const update = () => (desktop = query.matches);
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	/** Not before onboarding is finished or skipped (the field is missing on older servers). */
	const onboardingDone = $derived(
		(authStore.user as { onboarding_completed?: boolean } | null)?.onboarding_completed !== false
	);
	const showClassroomSetup = $derived(desktop && classroomStore.notConnected && onboardingDone);

	type Source = 'all' | 'gc' | 'sv';

	let query = $state('');
	let source = $state<Source>('all');
	let loadError = $state<string | null>(null);
	let devBusy = $state(false);
	let devStatus = $state('');

	const filters: { value: Source; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'gc', label: 'Classroom' },
		{ value: 'sv', label: 'StudentVUE' }
	];

	/**
	 * Hide and unhide show at once. A change waits here until the server confirms it (then the store
	 * has it) or fails (then it's dropped and the card goes back).
	 */
	let pendingHidden = $state<Record<string, boolean>>({});
	const courses = $derived(
		store.courses.map((c) => (c.id in pendingHidden ? { ...c, hidden: pendingHidden[c.id] } : c))
	);

	const byId = $derived(new Map(courses.map((c) => [c.id, c])));

	/** A Classroom class paired with a StudentVUE class in this list shows up as that one card. */
	function isMerged(course: CourseListItem): boolean {
		return course.source === 'gc' && (course.linked_course_ids ?? []).some((id) => byId.get(id)?.source === 'sv');
	}

	/** A merged card belongs to both sources. */
	function inSource(course: CourseListItem, wanted: Source): boolean {
		if (wanted === 'all' || course.source === wanted) return true;
		return wanted === 'gc' && (course.linked_course_ids ?? []).some((id) => byId.get(id)?.source === 'gc');
	}

	const cards = $derived(courses.filter((c) => !isMerged(c)));
	const hidden = $derived(cards.filter((c) => c.hidden));

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return cards.filter((c) => {
			if (c.hidden || !inSource(c, source)) return false;
			if (!q) return true;
			// A merged card is also findable by its Classroom name.
			const paired = c.source === 'sv' ? (c.linked_course_ids ?? []).map((id) => byId.get(id)?.name) : [];
			return [c.name, c.teacher, c.room, c.period, ...paired].some((v) => v?.toLowerCase().includes(q));
		});
	});

	let hideError = $state<string | null>(null);

	/** One request at a time per class, and the newest request decides what's shown. */
	const hideQueue = new Map<string, Promise<void>>();
	const hideLatest = new Map<string, number>();
	let hideSeq = 0;

	/** Applies the change now, saves it in the background, and puts it back if the save fails. */
	function applyHidden(course: CourseListItem, value: boolean, toastId?: number): void {
		const mine = ++hideSeq;
		hideLatest.set(course.id, mine);
		hideError = null;
		pendingHidden[course.id] = value;
		const run: Promise<void> = (hideQueue.get(course.id) ?? Promise.resolve()).then(async () => {
			try {
				await store.setHidden(course.id, value);
			} catch (err) {
				if (await redirectIfUnauthorized(err)) return;
				// A newer request for this class decides what's shown, not this one.
				if (hideLatest.get(course.id) !== mine) return;
				// "Hidden." would be untrue now; the note says what happened.
				if (toastId !== undefined) uiStore.dismissToast(toastId);
				hideError = `Couldn’t ${value ? 'hide' : 'unhide'} ${course.name}. ${errorMessage(err, 'Try again.')}`;
			} finally {
				if (hideLatest.get(course.id) === mine) {
					delete pendingHidden[course.id];
					hideLatest.delete(course.id);
				}
				if (hideQueue.get(course.id) === run) hideQueue.delete(course.id);
			}
		});
		hideQueue.set(course.id, run);
	}

	function setHidden(course: CourseListItem, value: boolean) {
		const toastId = uiStore.showToast({
			message: value ? 'Hidden.' : 'Unhidden.',
			undoLabel: 'Undo',
			onUndo: () => applyHidden(course, !value)
		});
		applyHidden(course, value, toastId);
	}

	async function reload() {
		loadError = null;
		try {
			await store.refresh();
			void store.autoSyncIfStale();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not load your classes.');
		}
	}

	$effect(() => {
		if (!store.loaded && !store.loading && !loadError) void reload();
	});

	/** Dev accounts: run one call and report it in a line with its latency. */
	async function runDev(label: string, task: () => Promise<string>) {
		if (devBusy) return;
		devBusy = true;
		devStatus = `${label}: running…`;
		const started = performance.now();
		const took = () => `${Math.round(performance.now() - started)} ms`;
		try {
			const result = await task();
			devStatus = `${label}: ${result} (${took()})`;
		} catch (err) {
			devStatus = `${label}: failed, ${errorMessage(err, 'unknown error')} (${took()})`;
			await redirectIfUnauthorized(err);
		} finally {
			devBusy = false;
		}
	}

	const syncSv = () => runDev('Sync SV', async () => `${await store.sync()} classes`);

	const refreshGc = () =>
		runDev('Refresh GC', async () => {
			const res = await refreshClassroomCourses();
			await store.refresh();
			return `${res.courses_count} classes`;
		});

	const runCourseMatch = () =>
		runDev('Course match', async () => {
			const res = await getCourseMatching();
			await store.refresh();
			return `${res.links.length} links, ${res.suggestions.length} suggestions, ${res.rejections.length} rejected`;
		});

	// A source label only tells you something when the list mixes both sources.
	const mixedSources = $derived(new Set(store.courses.map((c) => c.source)).size > 1);
	const canPair = $derived(mixedSources || store.courseSuggestionsCount > 0);

	/** Only a class that lives in one place needs saying which. */
	function sourceLabel(course: CourseListItem): string | null {
		if ((course.linked_course_ids?.length ?? 0) > 0) return null;
		return course.source === 'gc' ? 'Classroom' : 'StudentVUE';
	}

	function statusLine(course: CourseListItem): { text: string; error?: boolean } | null {
		if (course.missing_count > 0) return { text: `${course.missing_count} missing`, error: true };
		if (course.upcoming_count > 0) return { text: `${course.upcoming_count} upcoming` };
		return null;
	}

	function gradeText(course: CourseListItem): string {
		if (course.percent !== null) {
			return `${formatPercent(course.percent, 1)}${course.mark ? ` · ${course.mark}` : ''}`;
		}
		return course.mark ?? '';
	}

	function metaLine(course: CourseListItem): string {
		return [
			course.period ? `Period ${course.period}` : null,
			course.teacher,
			course.room ? `Room ${course.room}` : null
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

{#snippet subjectIcon(kind: ClassIcon)}
	<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		{#if kind === 'bio'}
			<path d="M9 3h6M10 3v6.5L5.5 18A2 2 0 0 0 7.2 21h9.6a2 2 0 0 0 1.7-3L14 9.5V3M8.5 14h7" />
		{:else if kind === 'history'}
			<path d="M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M3 10l9-6 9 6H3z" />
		{:else if kind === 'math'}
			<path d="M18 5H7l6 7-6 7h11" />
		{:else if kind === 'art'}
			<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H13a1.5 1.5 0 0 1 0-3h4a4 4 0 0 0 4-4c0-3.3-4-6-9-6z" />
			<circle cx="8" cy="10" r="1" fill="currentColor" stroke="none" />
			<circle cx="11.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
			<circle cx="15.5" cy="9" r="1" fill="currentColor" stroke="none" />
		{:else if kind === 'english'}
			<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22zM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2z" />
		{:else}
			<path d="M22 10v6M2 10l10-5 10 5-10 5z" />
			<path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5" />
		{/if}
	</svg>
{/snippet}

<svelte:head>
	<title>Classes — Raven</title>
</svelte:head>

<div class="classes-page">
	{#if authStore.notice}
		<div class="alert-info notice">
			<span role="status">{authStore.notice}</span>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => authStore.dismissNotice()}>
				Dismiss
			</button>
		</div>
	{/if}

	{#if authStore.user?.is_dev === true}
		<div class="dev-tools">
			<div class="dev-row" role="group" aria-label="Dev tools">
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={syncSv}>Sync SV</button>
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={refreshGc}>Refresh GC</button>
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={runCourseMatch}>
					Run course match
				</button>
				<a href="/settings/classroom" class="btn btn-dev btn-sm">Classroom debug</a>
			</div>
			<p class="dev-status" role="status">{devStatus}</p>
		</div>
	{/if}

	<div class="controls">
		<label class="input-icon-wrap search-box">
			<span class="sr-only">Search classes</span>
			<span class="input-icon" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="11" cy="11" r="7" />
					<path d="m20 20-3.5-3.5" />
				</svg>
			</span>
			<input
				id="class-search"
				class="input search-input"
				type="search"
				placeholder="Search classes"
				autocomplete="off"
				bind:value={query}
			/>
		</label>

		<FilterMenu label="Filter classes" group="Source" options={filters} bind:value={source} />

		{#if canPair}
			{@const suggested = store.courseSuggestionsCount}
			<button
				type="button"
				class={['btn pair-btn', suggested > 0 ? 'btn-primary' : 'btn-secondary']}
				aria-haspopup="dialog"
				onclick={() => (uiStore.pairOpen = true)}
			>
				<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
				</svg>
				<span>Pair <span class="pair-long">classes</span></span>
				{#if suggested > 0}
					<span class="pair-count tabular-nums">
						{suggested}<span class="sr-only"> suggested</span>
					</span>
				{/if}
			</button>
		{/if}
	</div>

	{#if showClassroomSetup}
		<ClassroomSetupCard />
	{/if}

	<NextSteps hideClassroom={showClassroomSetup} />

	{#if hideError}
		<div class="alert-error" role="alert">{hideError}</div>
	{/if}

	<p class="sr-only" role="status">
		{store.loaded || store.hasCachedData ? `${visible.length} ${visible.length === 1 ? 'class' : 'classes'} shown.` : ''}
	</p>

	{#if loadError && !store.hasCachedData}
		<div class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={reload}>Try again</button></div>
		</div>
	{:else if !store.loaded && !store.hasCachedData}
		<Skeleton variant="card" count={6} label="Loading classes" />
	{:else if store.courses.length === 0 && store.syncing}
		<p class="type-body muted" role="status">Syncing your classes from StudentVUE…</p>
	{:else if store.courses.length === 0}
		<section class="card empty" aria-labelledby="empty-h">
			<h2 id="empty-h" class="type-title">No classes yet</h2>
			<p class="type-body muted">
				{#if store.lastSyncedAt}
					StudentVUE didn’t return any classes for this term.
				{:else}
					Your classes sync automatically once StudentVUE responds.
				{/if}
			</p>
		</section>
	{:else if visible.length === 0}
		<section class="card empty">
			{#if hidden.length === cards.length}
				<h2 class="type-title">All your classes are hidden</h2>
				<p class="type-body muted">Bring them back from the list below.</p>
			{:else}
				<h2 class="type-title">No matching classes</h2>
				<p class="type-body muted">Try a different search or filter.</p>
			{/if}
		</section>
	{:else}
		<ul class="grid" aria-label="Your classes">
			{#each visible as course (course.id)}
				{@const st = statusLine(course)}
				{@const grade = gradeText(course)}
				{@const meta = metaLine(course)}
				{@const label = mixedSources ? sourceLabel(course) : null}
				<li class="grid-item">
					<a
						href={`/classes/${encodeURIComponent(course.id)}`}
						class="class-card"
						data-sveltekit-preload-data="hover"
						style:--accent={accentVar(course.name)}
					>
						<span class="subj-icon">
							{@render subjectIcon(classIcon(course.name))}
						</span>
						<div class="card-text">
							<h2 class="type-subtitle course-name">{course.name}</h2>
							{#if meta}
								<p class="type-body-sm muted meta">{meta}</p>
							{/if}
						</div>
						{#if label}
							<span class={['pill', course.source === 'sv' ? 'pill-outline' : 'pill-filled']}>
								{label}
							</span>
						{/if}
						{#if st || grade}
							<div class="card-foot">
								<span class="foot-status type-body-sm tabular-nums" class:status-err={st?.error}>
									{st?.text ?? ''}
								</span>
								<span class="foot-grade tabular-nums">{grade}</span>
							</div>
						{/if}
					</a>
					<div class="card-menu">
						<CardMenu
							label={`Options for ${course.name}`}
							actions={[{ label: 'Hide class', onSelect: () => setHidden(course, true) }]}
						/>
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if hidden.length > 0}
		<details class="hidden-classes">
			<summary>Hidden classes (<span class="tabular-nums">{hidden.length}</span>)</summary>
			<ul>
				{#each hidden as course (course.id)}
					<li>
						<a href={`/classes/${encodeURIComponent(course.id)}`}>{course.name}</a>
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => setHidden(course, false)}>
							Unhide<span class="sr-only"> {course.name}</span>
						</button>
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</div>

<style>
	.classes-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.dev-tools {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.controls {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}

	.search-box {
		flex: 1;
		min-width: 0;
		max-width: 360px;
	}

	.search-input {
		min-height: 40px;
		padding-top: 8px;
		padding-bottom: 8px;
	}

	.pair-btn {
		flex-shrink: 0;
		gap: 6px;
		padding: 8px 12px;
		white-space: nowrap;
	}

	/* Phones say just "Pair"; the full name stays available to screen readers. */
	@media (max-width: 479px) {
		.pair-btn {
			padding-inline: 10px;
		}

		/* Together these leave room for the whole placeholder at 360px. */
		.controls {
			gap: 6px;
		}

		.controls .search-input {
			padding-left: 34px;
			padding-right: 0;
		}

		.pair-long {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}

	@media (min-width: 768px) {
		.pair-btn {
			min-height: 40px;
		}
	}

	.pair-count {
		min-width: 18px;
		padding: 0 5px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font-size: 11px;
		line-height: 18px;
		text-align: center;
	}

	.btn-primary .pair-count {
		background-color: color-mix(in srgb, var(--color-on-primary) 20%, transparent);
	}

	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.grid-item {
		position: relative;
		display: flex;
		min-width: 0;
	}

	/* Sits over the card's top-right corner; it can't live inside the card's link. */
	.card-menu {
		position: absolute;
		top: 6px;
		right: 4px;
	}

	.hidden-classes summary {
		cursor: pointer;
		padding: 10px 0;
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.hidden-classes ul {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.hidden-classes li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 8px 14px;
	}

	.hidden-classes li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.hidden-classes a {
		min-width: 0;
		color: var(--color-on-surface);
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.class-card {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas:
			'icon text pill'
			'foot foot foot';
		align-content: start;
		align-items: center;
		column-gap: 10px;
		padding: 12px 40px 12px 14px;
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-outline-variant);
		border-top: 2px solid var(--accent);
		background-color: var(--color-card);
		color: var(--color-on-surface);
		text-decoration: none;
		transition: border-color var(--duration-state) var(--ease-state);
	}

	.class-card:hover {
		border-color: var(--color-outline);
		border-top-color: var(--accent);
	}

	.subj-icon {
		grid-area: icon;
		width: 34px;
		height: 34px;
		border-radius: var(--radius-md);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--accent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.card-text {
		grid-area: text;
		min-width: 0;
	}

	.course-name {
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
	}

	.meta {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.pill {
		grid-area: pill;
		align-self: start;
		padding: 2px 8px;
		border-radius: var(--radius-full);
		border: 1px solid transparent;
		font-size: 11px;
		font-weight: 500;
		line-height: 14px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	.pill-outline {
		border-color: var(--color-outline-variant);
	}

	.pill-filled {
		background-color: var(--color-surface-container-high);
	}

	.card-foot {
		grid-area: foot;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.foot-status {
		color: var(--color-on-surface-variant);
	}

	.status-err {
		color: var(--color-error);
		font-weight: 600;
	}

	.foot-grade {
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}

	/* Tablet and desktop: Stitch grid with the icon above the name and the footer at the bottom */
	@media (min-width: 640px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-md);
		}

		.class-card {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-rows: auto 1fr auto;
			grid-template-areas:
				'icon pill'
				'text text'
				'foot foot';
			align-content: stretch;
			align-items: start;
			row-gap: var(--space-md);
			padding: 18px 20px;
		}

		/* Level with the kebab, and clear of it. */
		.pill {
			margin-right: 22px;
		}

		.card-menu {
			top: 10px;
			right: 8px;
		}

		.card-foot {
			margin-top: 0;
		}

		.meta {
			margin-top: 2px;
		}
	}

	@media (min-width: 1120px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (min-width: 1600px) {
		.grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
</style>
