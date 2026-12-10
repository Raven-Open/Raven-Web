<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore as store } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar, classIcon, type ClassIcon } from '$lib/classes/accent';
	import { formatPercent } from '$lib/format';
	import type { CourseListItem } from '$lib/api/studentvue';
	import { refreshClassroomCourses } from '$lib/api/classroom';
	import { getCourseMatching } from '$lib/api/matching';
	import FilterMenu from '$lib/components/FilterMenu.svelte';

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

	const byId = $derived(new Map(store.courses.map((c) => [c.id, c])));

	/** A Classroom class paired with a StudentVUE class in this list shows up as that one card. */
	function isMerged(course: CourseListItem): boolean {
		return course.source === 'gc' && (course.linked_course_ids ?? []).some((id) => byId.get(id)?.source === 'sv');
	}

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return store.courses.filter((c) => {
			if (source !== 'all' && c.source !== source) return false;
			if (source === 'all' && isMerged(c)) return false;
			if (!q) return true;
			// A merged card is also findable by its Classroom name.
			const paired = c.source === 'sv' ? (c.linked_course_ids ?? []).map((id) => byId.get(id)?.name) : [];
			return [c.name, c.teacher, c.room, c.period, ...paired].some((v) => v?.toLowerCase().includes(q));
		});
	});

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

	function sourceLabel(course: CourseListItem): string {
		if (course.source === 'gc') return 'Classroom';
		return (course.linked_course_ids?.length ?? 0) > 0 ? 'Linked' : 'StudentVUE';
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
			<a href="/classes/pair" class="btn btn-secondary pair-btn">
				<span>Pair <span class="pair-long">classes</span></span>
				{#if store.courseSuggestionsCount > 0}
					<span class="pair-count tabular-nums">
						{store.courseSuggestionsCount}<span class="sr-only"> suggested</span>
					</span>
				{/if}
			</a>
		{/if}
	</div>

	<p class="sr-only" role="status">
		{store.loaded ? `${visible.length} ${visible.length === 1 ? 'class' : 'classes'} shown.` : ''}
	</p>

	{#if loadError}
		<div class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={reload}>Try again</button></div>
		</div>
	{:else if !store.loaded || (store.courses.length === 0 && store.syncing)}
		<p class="type-body muted" role="status">
			{store.syncing ? 'Syncing your classes from StudentVUE…' : 'Loading your classes…'}
		</p>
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
			<h2 class="type-title">No matching classes</h2>
			<p class="type-body muted">Try a different search or filter.</p>
		</section>
	{:else}
		<ul class="grid" aria-label="Your classes">
			{#each visible as course (course.id)}
				{@const st = statusLine(course)}
				{@const grade = gradeText(course)}
				{@const meta = metaLine(course)}
				<li class="grid-item">
					<a
						href={`/classes/${encodeURIComponent(course.id)}`}
						class="class-card"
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
						{#if mixedSources}
							<span class={['pill', course.source === 'sv' ? 'pill-outline' : 'pill-filled']}>
								{sourceLabel(course)}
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
				</li>
			{/each}
		</ul>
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

	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.grid-item {
		display: flex;
		min-width: 0;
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
		padding: 12px 14px;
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
</style>
