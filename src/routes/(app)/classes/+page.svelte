<script lang="ts">
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore as store } from '$lib/stores/studentvue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';
	import CardMenu from '$lib/components/CardMenu.svelte';
	import ClassColorPicker from '$lib/components/ClassColorPicker.svelte';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { classTitleTransitionName, resolveClassColorVar, transitionNameFromHref } from '$lib/styles/classColors';
	import { gradeText, officialDisplay } from '$lib/components/grades/helpers';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import type { CourseListItem } from '$lib/api/studentvue';
	import { refreshClassroomCourses } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import FilterMenu from '$lib/components/FilterMenu.svelte';
	import NextSteps from '$lib/components/NextSteps.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ClassroomSetupCard from '$lib/components/classroom/ClassroomSetupCard.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import {
		cardSecondaryLine,
		classIcon,
		compactCardSecondaryLine,
		upcomingDueForCourse,
		type ClassIcon
	} from '$lib/classes/subjectIcon';
	import { gradeRingForCourse, type GradeRingSpec } from '$lib/classes/gradeRing';
	import { flagVariant, hasFlag } from '$lib/flags';
	import { recordFunnelEvent } from '$lib/api/funnel';
	import { takeSignupToGradesMs } from '$lib/onboarding/session';
	import { hasRealGrades, markRealGradesSeen } from '$lib/push/prompt';
	import ShowGradesToggle from '$lib/components/ShowGradesToggle.svelte';

	/** Not before onboarding is finished or skipped (the field is missing on older servers). */
	const onboardingDone = $derived(
		(authStore.user as { onboarding_completed?: boolean } | null)?.onboarding_completed !== false
	);
	const showClassroomSetup = $derived(classroomStore.notConnected && onboardingDone);

	/** One centered column of row cards instead of the card grid. */
	const redesigned = $derived(hasFlag('classes_redesign'));

	/** How a classic card draws the grade's progress; null draws none. The redesigned cards never do. */
	const gradeProgressVariant = $derived(redesigned ? null : flagVariant('classes_grade_progress'));
	const RING_RADIUS = 22;
	const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

	type Source = 'all' | 'gc' | 'sv';

	let query = $state('');
	let source = $state<Source>('all');
	let loadError = $state<string | null>(null);
	let devBusy = $state(false);
	let devStatus = $state('');
	let revealAll = $state(false);
	const isGradeBlurred = $derived(privacyStore.blurGrades && !revealAll);
	let hiddenOpen = $state(false);
	let colorPickerCourse = $state<CourseListItem | null>(null);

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
			if (store.hasCachedData) {
				uiStore.showStaleToast("Couldn't refresh classes — showing saved copy.");
			}
		}
	}

	$effect(() => {
		if (!store.loaded && !store.loading && !loadError) void reload();
	});

	/** Due-soon strips are a bonus: load Today quietly, never block or show an error here. */
	$effect(() => {
		if (!todayStore.data && !todayStore.loading) void todayStore.load();
	});

	let lastSvSyncVersion = store.syncVersion;
	let lastGcSyncVersion = classroomStore.syncVersion;
	$effect(() => {
		const sv = store.syncVersion;
		const gc = classroomStore.syncVersion;
		if (sv !== lastSvSyncVersion || gc !== lastGcSyncVersion) {
			lastSvSyncVersion = sv;
			lastGcSyncVersion = gc;
			untrack(() => void todayStore.load(true));
		}
	});

	const dueItems = $derived(todayStore.data?.due_items ?? []);

	/** First real grades on screen: time the signup funnel once, and make the soft notification prompt eligible. */
	let gradesMarked = false;
	$effect(() => {
		const user = authStore.user;
		if (gradesMarked || !user || !hasRealGrades(store.courses)) return;
		gradesMarked = true;
		markRealGradesSeen(user.id);
		const elapsedMs = takeSignupToGradesMs();
		if (elapsedMs !== null) recordFunnelEvent('first_grades_loaded', { elapsedMs });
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
	/** With nothing suggested, Pair classes is a quiet button at the bottom, next to Hidden classes. */
	const showBottomPair = $derived(canPair && store.courseSuggestionsCount === 0);

	/** Only a class that lives in one place needs saying which. */
	function sourceLabel(course: CourseListItem): string | null {
		if ((course.linked_course_ids?.length ?? 0) > 0) return null;
		return course.source === 'gc' ? 'Classroom' : 'StudentVUE';
	}

	/** StudentVUE's own grade only: a marks-only class never shows Raven's calculated percent here. */
	function cardGrade(course: CourseListItem): string {
		const official = officialDisplay(course);
		const text = gradeText(official.percent, official.mark, 2);
		return text === '—' ? '' : text;
	}
</script>

<svelte:head>
	<title>Classes — Raven</title>
</svelte:head>

{#snippet pairButton(suggested: number)}
	<button
		type="button"
		class="btn btn-secondary pair-btn"
		aria-haspopup="dialog"
		onclick={() => (uiStore.pairOpen = true)}
	>
		<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
		</svg>
		<span>Pair <span class="pair-long">classes</span></span>
		<span class="pair-count tabular-nums">
			{suggested}<span class="sr-only"> suggested</span>
		</span>
	</button>
{/snippet}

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

{#snippet sourcePill(course: CourseListItem, label: string)}
	<span class={['pill', course.source === 'sv' ? 'pill-outline' : 'pill-filled']}>
		{label}
	</span>
{/snippet}

{#snippet cardMenu(course: CourseListItem)}
	<div class="card-menu">
		<CardMenu
			label={`Options for ${course.name}`}
			actions={[
				{ label: 'Class color', onSelect: () => (colorPickerCourse = course) },
				{ label: 'Hide class', onSelect: () => setHidden(course, true) }
			]}
		/>
	</div>
{/snippet}

{#snippet classicGrade(course: CourseListItem, grade: string)}
	{#if grade}
		<div class="card-grade tabular-nums">
			<GradeValue
				value={grade}
				ariaLabel={`${course.name} grade`}
				revealedOverride={revealAll}
			/>
		</div>
	{/if}
{/snippet}

{#snippet classicSecondary(secondary: ReturnType<typeof cardSecondaryLine>)}
	{#if secondary}
		<p class={['type-body-sm muted card-secondary tabular-nums', secondary.error && 'status-err']}>
			{secondary.text}
		</p>
	{/if}
{/snippet}

<!-- Ring and bar are decorative: the grade next to them is the text. While grades are blurred only the track is drawn. -->
{#snippet gradeRing(progress: GradeRingSpec)}
	<svg class="grade-progress grade-ring" viewBox="0 0 56 56" width="56" height="56" fill="none" stroke-width="5.5" aria-hidden="true">
		<circle class="ring-track" cx="28" cy="28" r={RING_RADIUS} />
		<!-- At 0 the round cap would still leave a dot. -->
		{#if !isGradeBlurred && progress.fraction > 0}
			<circle
				class={['ring-arc', `progress-${progress.tone}`]}
				cx="28"
				cy="28"
				r={RING_RADIUS}
				stroke-linecap="round"
				stroke-dasharray={RING_LENGTH}
				stroke-dashoffset={RING_LENGTH * (1 - progress.fraction)}
				transform="rotate(-90 28 28)"
			/>
		{/if}
	</svg>
{/snippet}

{#snippet gradeBar(progress: GradeRingSpec)}
	<div class="grade-progress grade-bar" aria-hidden="true">
		{#if !isGradeBlurred && progress.fraction > 0}
			<div class={['bar-fill', `progress-${progress.tone}`]} style:width={`${progress.fraction * 100}%`}></div>
		{/if}
	</div>
{/snippet}

<div class="classes-page" class:classes-v2={redesigned}>
	{#if authStore.notice}
		<div class="alert-info notice">
			<span role="status">{authStore.notice}</span>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => authStore.dismissNotice()}>
				Dismiss
			</button>
		</div>
	{/if}

	{#if authStore.user?.is_dev === true && !uiStore.hideDevButtons}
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
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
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

		{#if mixedSources}
			<FilterMenu label="Filter classes" group="Source" options={filters} bind:value={source} />
		{/if}

		<ShowGradesToggle bind:revealed={revealAll} />

		{#if canPair && store.courseSuggestionsCount > 0}
			{@render pairButton(store.courseSuggestionsCount)}
		{/if}

		<a href="/classes/due" class="btn btn-secondary due-link" data-sveltekit-preload-data="hover">Due</a>
	</div>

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
		<div class="skeleton-grid">
			<Skeleton variant="card" count={6} label="Loading classes" />
		</div>
	{:else if store.courses.length === 0 && store.syncing}
		<p class="type-body muted" role="status">Syncing your classes from StudentVUE…</p>
	{:else if store.courses.length === 0}
		<EmptyState
			message="No classes yet"
			detail={store.lastSyncedAt
				? 'StudentVUE didn’t return any classes for this term.'
				: 'Your classes sync automatically once StudentVUE responds.'}
		/>
	{:else if visible.length === 0}
		{#if hidden.length === cards.length}
			<EmptyState message="All your classes are hidden" detail="Bring them back from the list below." />
		{:else}
			<EmptyState message="No matching classes" detail="Try a different search or filter." />
		{/if}
	{:else}
		<ul class="grid" aria-label="Your classes">
			{#each visible as course (course.id)}
				{@const grade = cardGrade(course)}
				{@const label = mixedSources ? sourceLabel(course) : null}
				{@const accent = resolveClassColorVar(course.id, course.name, privacyStore.classColors)}
				{@const transitionName = classTitleTransitionName(course.id)}
				{@const upcoming = upcomingDueForCourse(course, dueItems, Date.now())}
				{@const secondary = redesigned
					? compactCardSecondaryLine(course, upcoming)
					: cardSecondaryLine(course, upcoming.length > 0)}
				{@const progress = gradeProgressVariant ? gradeRingForCourse(officialDisplay(course)) : null}
				<li
					class="grid-item class-card"
					style:--accent={accent}
					animate:flip={{ duration: flipDuration(340) }}
					in:fade={{ duration: fadeDuration(280) }}
				>
					{#if redesigned}
						<span class="card-badge" aria-hidden="true">
							{@render subjectIcon(classIcon(course.name))}
						</span>
						<div class="card-main">
							<div class="card-title">
								<h2 class="course-name" style="view-transition-name: {transitionName}">
									<!-- Stretched link: its ::after covers the row. -->
									<a
										href={`/classes/${encodeURIComponent(course.id)}`}
										class="card-link"
										data-sveltekit-preload-data="hover"
									>{course.name}</a>
								</h2>
								{#if label}
									{@render sourcePill(course, label)}
								{/if}
							</div>
							{#if secondary}
								<p class={['type-body-sm muted card-secondary tabular-nums', secondary.error && 'status-err']}>
									{secondary.text}
								</p>
							{/if}
						</div>
						<div class="card-side">
							{#if grade}
								<div class="card-grade tabular-nums">
									<GradeValue
										value={grade}
										ariaLabel={`${course.name} grade`}
										revealedOverride={revealAll}
									/>
								</div>
							{/if}
							{@render cardMenu(course)}
						</div>
					{:else}
						<div class="card-top">
							<h2 class="course-name" style="view-transition-name: {transitionName}">
								<span class="subj-icon" aria-hidden="true">
									{@render subjectIcon(classIcon(course.name))}
								</span>
								<!-- Stretched link: its ::after covers the card, so the grade button can sit above it. -->
								<a
									href={`/classes/${encodeURIComponent(course.id)}`}
									class="card-link"
									data-sveltekit-preload-data="hover"
								>{course.name}</a>
							</h2>
							{#if label}
								{@render sourcePill(course, label)}
							{/if}
						</div>

						{#if progress && gradeProgressVariant === 'rings'}
							<div class="card-metrics-row">
								<div class="card-metrics">
									{@render classicGrade(course, grade)}
									{@render classicSecondary(secondary)}
								</div>
								{@render gradeRing(progress)}
							</div>
						{:else if progress && gradeProgressVariant === 'bars'}
							<div class="card-bar-row">
								{@render gradeBar(progress)}
								{@render classicGrade(course, grade)}
							</div>
							{@render classicSecondary(secondary)}
						{:else}
							{@render classicGrade(course, grade)}
							{@render classicSecondary(secondary)}
						{/if}
						{#if upcoming.length > 0}
							<div class="card-upcoming">
								<ul class="upcoming" aria-label={`Due soon in ${course.name}`}>
									{#each upcoming.slice(0, 2) as item (item.id)}
										{@const tName = transitionNameFromHref(item.assignment_href)}
										<li>
											<a
												class="upcoming-entry"
												href={item.assignment_href}
												data-sveltekit-preload-data="hover"
												onpointerdown={() => tName && uiStore.armTitleTransition(tName)}
												onclick={() => tName && uiStore.armTitleTransition(tName)}
											>
												<span
													class="upcoming-title"
													style:view-transition-name={tName && uiStore.activeTitleTransition === tName ? tName : undefined}
												>{item.title}</span>
												<span class={['upcoming-tag', item.bucket === 'today' && 'upcoming-tag-today']}>
													{item.bucket === 'today' ? 'Due today' : 'Due tomorrow'}
												</span>
											</a>
										</li>
									{/each}
								</ul>
								{#if upcoming.length > 2}
									<a
										class="upcoming-more type-body-sm"
										href={`/classes/due?course=${encodeURIComponent(course.id)}`}
										data-sveltekit-preload-data="hover"
									>+{upcoming.length - 2} more</a>
								{/if}
							</div>
						{/if}
						{@render cardMenu(course)}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if showClassroomSetup}
		<ClassroomSetupCard />
	{/if}

	<NextSteps hideClassroom={showClassroomSetup} />

	{#if hidden.length > 0 || showBottomPair}
		<div class="bottom-section">
			<div class="bottom-bar">
				{#if hidden.length > 0}
					<button
						type="button"
						class="hidden-toggle"
						aria-expanded={hiddenOpen}
						aria-controls="hidden-classes-list"
						onclick={() => (hiddenOpen = !hiddenOpen)}
					>
						<svg class="chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="m9 6 6 6-6 6" />
						</svg>
						<span>Hidden classes (<span class="tabular-nums">{hidden.length}</span>)</span>
					</button>
				{/if}
				{#if showBottomPair}
					<button
						type="button"
						class="btn btn-ghost pair-quiet"
						aria-haspopup="dialog"
						onclick={() => (uiStore.pairOpen = true)}
					>
						<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
						</svg>
						<span>Pair classes</span>
					</button>
				{/if}
			</div>
			{#if hidden.length > 0}
				<div class="collapse" class:open={hiddenOpen} inert={!hiddenOpen}>
					<div class="collapse-inner">
						<ul id="hidden-classes-list" class="hidden-list" aria-label="Hidden classes">
							{#each hidden as course (course.id)}
								<li>
									<a href={`/classes/${encodeURIComponent(course.id)}`}>{course.name}</a>
									<button type="button" class="btn btn-secondary btn-sm" onclick={() => setHidden(course, false)}>
										Unhide<span class="sr-only"> {course.name}</span>
									</button>
								</li>
							{/each}
						</ul>
					</div>
				</div>
			{/if}
		</div>
	{/if}

	{#if colorPickerCourse}
		{@const activeCourse = colorPickerCourse}
		<Modal
			title="Class color"
			subtitle={activeCourse.name}
			width="narrow"
			onClose={() => (colorPickerCourse = null)}
		>
			<ClassColorPicker courseId={activeCourse.id} courseName={activeCourse.name} />
			{#snippet footer(close)}
				<button type="button" class="btn btn-primary" onclick={close}>
					Done
				</button>
			{/snippet}
		</Modal>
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
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.search-box {
		flex: 1;
		min-width: 140px;
		max-width: 360px;
	}

	.search-input {
		min-height: 44px;
		padding-top: var(--space-sm);
		padding-bottom: var(--space-sm);
	}

	.controls :global(.reveal-all-btn),
	.pair-btn {
		flex-shrink: 0;
		min-height: 44px;
		gap: var(--space-xs);
		padding: var(--space-sm) var(--space-compact);
		white-space: nowrap;
	}

	/* Phones say just "Pair"; the full name stays available to screen readers. */
	@media (max-width: 479px) {
		.pair-btn {
			padding-inline: var(--space-compact);
		}

		.controls {
			gap: var(--space-xs);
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

	.due-link {
		flex-shrink: 0;
		min-height: 44px;
		text-decoration: none;
		white-space: nowrap;
	}

	.bottom-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.bottom-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		flex-wrap: wrap;
	}

	.hidden-toggle,
	.pair-quiet {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		min-height: 36px;
		padding: 0 var(--space-sm);
		border: none;
		background: transparent;
		font-family: inherit;
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
		cursor: pointer;
		transition: color var(--duration-state) var(--ease-state);
	}

	.hidden-toggle {
		margin-left: calc(var(--space-sm) * -1);
	}

	.hidden-toggle:hover,
	.pair-quiet:hover {
		color: var(--color-on-surface);
		background: transparent;
	}

	.chevron {
		transition: transform var(--duration-state) var(--ease-state);
	}

	.hidden-toggle[aria-expanded='true'] .chevron {
		transform: rotate(90deg);
	}

	.collapse {
		display: grid;
		grid-template-rows: 0fr;
		opacity: 0;
		transition:
			grid-template-rows var(--duration-state) var(--ease-state),
			opacity var(--duration-state) var(--ease-state);
	}

	.collapse.open {
		grid-template-rows: 1fr;
		opacity: 1;
	}

	.collapse-inner {
		overflow: hidden;
		min-height: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		.collapse,
		.chevron {
			transition: none;
		}
	}

	@media (min-width: 768px) {
		.search-input,
		.controls :global(.reveal-all-btn),
		.due-link,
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

	.grid,
	.skeleton-grid :global(.skeleton-card) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	/* Sits over the card's top-right corner, above the stretched link. */
	.card-menu {
		position: absolute;
		z-index: 1;
		top: var(--space-sm);
		right: var(--space-xs);
	}

	.hidden-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.hidden-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-md);
	}

	.hidden-list li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.hidden-list a {
		min-width: 0;
		color: var(--color-on-surface);
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.class-card {
		position: relative;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border-radius: var(--radius-lg);
		border: 1.5px solid var(--color-card-border, var(--color-outline-variant));
		border-top: 2.5px solid var(--accent);
		background-color: var(--color-card);
		box-shadow: var(--shadow-card, none);
		color: var(--color-on-surface);
		transition:
			border-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.class-card:hover {
			border-color: var(--color-outline);
			border-top-color: var(--accent);
		}
	}

	/* Only a press on the link scales the card, not a press on the grade button inside it. */
	.class-card:has(.card-link:active) {
		transform: scale(var(--press-scale));
	}

	.card-link {
		color: inherit;
		text-decoration: none;
	}

	.card-link::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-lg);
	}

	.card-link:focus-visible {
		outline: none;
	}

	.card-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.card-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm);
		padding-right: var(--space-xl);
		min-width: 0;
	}

	.course-name {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin: 0;
		min-width: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		line-height: 1.25;
		text-wrap: balance;
		overflow-wrap: anywhere;
	}

	.subj-icon {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-md);
		color: var(--accent);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
	}

	/* Sibling of the stretched card link (never nested in it), lifted above it so each entry is its own tap target. */
	.card-upcoming {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: auto calc(var(--space-sm) * -1) calc(var(--space-xs) * -1);
		padding-top: var(--space-xs);
		border-top: 1px solid var(--color-outline-variant);
	}

	.upcoming {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.upcoming-entry {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
		min-height: 44px;
		padding: 8px 10px;
		border-radius: var(--radius-md);
		color: var(--color-on-surface);
		text-decoration: none;
		transition:
			background-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.upcoming-entry:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.upcoming-entry:active {
		background-color: var(--color-surface-container-high);
		transform: scale(var(--press-scale));
	}

	.upcoming-entry:focus-visible,
	.upcoming-more:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.upcoming-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.3;
	}

	.upcoming-tag {
		flex-shrink: 0;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}

	.upcoming-tag-today {
		color: var(--color-on-surface);
	}

	.upcoming-more {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-height: 44px;
		margin: -6px 0;
		padding: 0 10px;
		white-space: nowrap;
		color: var(--color-on-surface-variant);
		text-decoration: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.upcoming-more:hover {
			color: var(--color-on-surface);
		}
	}

	.card-grade {
		position: relative;
		z-index: 1;
		align-self: flex-start;
		font-family: var(--font-display);
		font-size: 28px;
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: -0.02em;
		color: var(--color-on-surface);
	}

	/* Directly under the grade; the due-soon strip takes the card's bottom. */
	.card-secondary {
		margin: 0;
		overflow-wrap: anywhere;
	}

	/* classes_grade_progress `rings`: the grade and its line on the left, the ring on the right. */
	.card-metrics-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.card-metrics {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	/* classes_grade_progress `bars`: the bar on the left, the grade on the right, its line below both. */
	.card-bar-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs) var(--space-md);
	}

	/* Taps on a plain grade open the class like the rest of the card; a blurred one is a button. */
	.card-bar-row .card-grade {
		flex-shrink: 0;
		align-self: auto;
		margin-left: auto;
		font-size: 18px;
		white-space: nowrap;
		pointer-events: none;
	}

	.card-bar-row .card-grade :global(button) {
		pointer-events: auto;
	}

	@media (min-width: 480px) {
		.card-bar-row .card-grade {
			font-size: 24px;
		}
	}

	/* The ring and the bar share these colors. */
	.grade-progress {
		--progress-track: color-mix(in srgb, var(--color-outline-variant) 75%, transparent);
		--progress-a: #1E824C;
		--progress-b: #D97706;
		--progress-c: #C53030;
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .grade-progress {
			--progress-track: color-mix(in srgb, var(--color-outline-variant) 60%, transparent);
			--progress-a: #57C485;
			--progress-b: #F0A44B;
			--progress-c: #EB7373;
		}
	}

	:global(:root[data-theme='dark']) .grade-progress {
		--progress-track: color-mix(in srgb, var(--color-outline-variant) 60%, transparent);
		--progress-a: #57C485;
		--progress-b: #F0A44B;
		--progress-c: #EB7373;
	}

	.progress-green {
		--progress-color: var(--progress-a);
	}

	.progress-orange {
		--progress-color: var(--progress-b);
	}

	.progress-red {
		--progress-color: var(--progress-c);
	}

	.grade-ring {
		flex-shrink: 0;
	}

	.ring-track {
		stroke: var(--progress-track);
	}

	.ring-arc {
		stroke: var(--progress-color);
	}

	.grade-bar {
		flex: 1 1 64px;
		min-width: 0;
		height: 8px;
		overflow: hidden;
		border-radius: var(--radius-full);
		background-color: var(--progress-track);
	}

	.bar-fill {
		height: 100%;
		border-radius: inherit;
		background-color: var(--progress-color);
	}

	.status-err {
		color: var(--color-error);
		font-weight: 600;
	}

	.pill {
		flex-shrink: 0;
		padding: 2px var(--space-sm);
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

	@media (min-width: 640px) {
		.grid,
		.skeleton-grid :global(.skeleton-card) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-md);
		}

		.class-card {
			padding: var(--space-md) var(--space-lg) var(--space-md) var(--space-lg);
			gap: var(--space-compact);
		}

		.card-metrics {
			gap: var(--space-compact);
		}

		/* Keep unpaired source pill clear of the kebab button. */
		.card-top {
			padding-right: var(--space-lg);
		}

		.card-menu {
			top: var(--space-compact);
			right: var(--space-sm);
		}
	}

	@media (min-width: 1120px) {
		.grid,
		.skeleton-grid :global(.skeleton-card) {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (min-width: 1600px) {
		.grid,
		.skeleton-grid :global(.skeleton-card) {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.class-card:has(.card-link:active),
		.upcoming-entry:active {
			transform: none;
		}
	}

	/*
	 * classes_redesign: one centered column of row cards. Kept last so it wins over the grid and card
	 * rules above, media queries included.
	 */
	.classes-v2 {
		width: 100%;
		max-width: 768px;
		margin-inline: auto;
	}

	.classes-v2 .search-box {
		max-width: none;
	}

	.classes-v2 .grid,
	.classes-v2 .skeleton-grid :global(.skeleton-card) {
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-compact);
	}

	/* The loading rows match the real ones: badge, two lines, grade. */
	.classes-v2 .skeleton-grid :global(.sk-card) {
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) auto;
		align-content: center;
		align-items: center;
		gap: var(--space-xs) var(--space-md);
		min-height: 72px;
		padding: var(--space-md);
		border-radius: var(--radius-xl);
	}

	.classes-v2 .skeleton-grid :global(.sk-card)::before {
		content: '';
		grid-row: 1 / span 2;
		grid-column: 1;
		aspect-ratio: 1;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
	}

	.classes-v2 .skeleton-grid :global(.sk-title),
	.classes-v2 .skeleton-grid :global(.sk-sub) {
		grid-column: 2;
	}

	.classes-v2 .skeleton-grid :global(.sk-metric) {
		grid-row: 1 / span 2;
		grid-column: 3;
		width: 64px;
	}

	/*
	 * A container can't restyle itself in its own query, so the row may always wrap. It only does once
	 * the query below gives the grade a full line.
	 */
	.classes-v2 .class-card {
		--badge-size: 40px;
		container-type: inline-size;
		flex-flow: row wrap;
		align-items: center;
		align-content: center;
		gap: var(--space-xs) var(--space-md);
		min-height: 72px;
		padding: var(--space-md);
		border: 1.5px solid var(--color-card-border, var(--color-outline-variant));
		border-radius: var(--radius-xl);
	}

	.classes-v2 .card-link::after {
		border-radius: var(--radius-xl);
	}

	@media (hover: hover) and (pointer: fine) {
		.classes-v2 .class-card:hover {
			border-color: var(--color-outline);
		}
	}

	/* An open menu hangs over the next row, which would otherwise paint on top of it. */
	.classes-v2 .class-card:has(.card-menu :global([aria-expanded='true'])) {
		z-index: 2;
	}

	.card-badge {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--badge-size);
		min-height: var(--badge-size);
		aspect-ratio: 1;
		border-radius: var(--radius-full);
		color: var(--accent);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
	}

	.card-badge svg {
		width: 20px;
		height: 20px;
	}

	.card-main {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.card-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px var(--space-sm);
		min-width: 0;
	}

	.classes-v2 .course-name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}

	.classes-v2 .card-secondary {
		overflow: hidden;
		font-size: 14px;
		line-height: 20px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.card-side {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: var(--space-xs);
	}

	/* Taps on a plain grade open the class like the rest of the row; a blurred one is a button. */
	.classes-v2 .card-grade {
		align-self: auto;
		font-size: 24px;
		white-space: nowrap;
		pointer-events: none;
	}

	.classes-v2 .card-grade :global(button) {
		pointer-events: auto;
	}

	/* The dots line up near the row's padding edge, not a button's width inside it. */
	.classes-v2 .card-menu {
		position: relative;
		top: auto;
		right: auto;
		z-index: 1;
		margin-right: calc(var(--space-sm) * -1);
	}

	/* Drop the phone nudge meant for a card's corner. */
	.classes-v2 .card-menu :global(.kebab) {
		margin: 0;
	}

	@media (max-width: 479px) {
		.classes-v2 .class-card {
			--badge-size: 36px;
			gap: var(--space-xs) var(--space-compact);
			padding: var(--space-compact);
		}

		.classes-v2 .skeleton-grid :global(.sk-card) {
			grid-template-columns: 36px minmax(0, 1fr) auto;
			padding: var(--space-compact);
		}

		.classes-v2 .card-grade {
			font-size: 18px;
		}
	}

	/* Too narrow for name and grade side by side (320 px, or 200% zoom): the grade goes under the text. */
	@container (max-width: 300px) {
		.classes-v2 .card-side {
			display: contents;
		}

		.classes-v2 .card-grade {
			order: 1;
			flex: 0 0 calc(100% - var(--badge-size) - var(--space-compact));
			margin-left: calc(var(--badge-size) + var(--space-compact));
		}
	}
</style>
