<script lang="ts">
	import { authStore } from '$lib/stores/auth.svelte';
	import { studentVueStore as store } from '$lib/stores/studentvue.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar, classAccent, type ClassAccent } from '$lib/classes/accent';
	import { formatPercent } from '$lib/format';
	import type { CourseListItem } from '$lib/api/studentvue';

	type Source = 'all' | 'gc' | 'sv';

	let query = $state('');
	let source = $state<Source>('all');
	let loadError = $state<string | null>(null);

	const filters: { value: Source; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'gc', label: 'Classroom' },
		{ value: 'sv', label: 'StudentVUE' }
	];

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return store.courses.filter((c) => {
			if (source !== 'all' && c.source !== source) return false;
			if (!q) return true;
			return [c.name, c.teacher, c.room, c.period].some((v) => v?.toLowerCase().includes(q));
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

	function statusLine(course: CourseListItem): { text: string; error?: boolean } {
		if (course.missing_count > 0) {
			return { text: `${course.missing_count} missing`, error: true };
		}
		if (course.upcoming_count > 0) {
			return { text: `${course.upcoming_count} upcoming` };
		}
		if (course.source === 'sv') {
			return { text: 'Not in Classroom' };
		}
		return { text: 'Google Classroom' };
	}

	function metaLine(course: CourseListItem): string {
		return (
			[
				course.period ? `Period ${course.period}` : null,
				course.teacher,
				course.room ? `Room ${course.room}` : null
			]
				.filter(Boolean)
				.join(' · ') || 'No schedule details'
		);
	}
</script>

{#snippet subjectIcon(kind: ClassAccent)}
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
		{:else}
			<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22zM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2z" />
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
				placeholder="Search classes..."
				autocomplete="off"
				bind:value={query}
			/>
		</label>

		<div class="filter-row">
			<div class="segmented" role="tablist" aria-label="Filter classes by source">
				{#each filters as f (f.value)}
					<button
						type="button"
						role="tab"
						aria-selected={source === f.value}
						onclick={() => (source = f.value)}
					>
						{f.label}
					</button>
				{/each}
			</div>

			<p class="count type-body-sm muted tabular-nums">
				{#if store.syncing && !store.loaded}
					Syncing…
				{:else}
					{visible.length} {visible.length === 1 ? 'class' : 'classes'}
				{/if}
			</p>
		</div>
	</div>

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
				{@const accent = classAccent(course.name)}
				{@const st = statusLine(course)}
				<li class="grid-item">
				<a
					href={`/classes/${encodeURIComponent(course.id)}`}
					class="class-card"
					style:--accent={accentVar(course.name)}
				>
					<div class="card-top">
						<div class="card-id">
							<span class="subj-icon">
								{@render subjectIcon(accent)}
							</span>
							<div class="card-text-mobile">
								<h2 class="type-subtitle course-name">{course.name}</h2>
								<p class="type-body-sm muted meta">{metaLine(course)}</p>
							</div>
						</div>
						<div class="source-pills">
							{#if course.source === 'sv'}
								<span class="pill pill-outline">StudentVUE</span>
							{:else}
								<span class="pill pill-filled">Classroom</span>
							{/if}
						</div>
					</div>

					<div class="card-text-desktop">
						<h2 class="type-subtitle course-name">{course.name}</h2>
						<p class="type-body-sm muted meta">{metaLine(course)}</p>
					</div>

					<footer class="card-foot">
						<span class="foot-status type-body-sm tabular-nums" class:status-err={st.error}>
							{st.text}
						</span>
						<span class="foot-grade tabular-nums">
							{#if course.percent !== null}
								Grade {formatPercent(course.percent, 1)}{course.mark ? ` · ${course.mark}` : ''}
							{:else if course.mark}
								{course.mark}
							{:else if course.source === 'gc'}
								Open class
							{:else}
								No grade
							{/if}
						</span>
					</footer>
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

	.controls {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.search-input {
		min-height: 38px;
		padding-top: 7px;
		padding-bottom: 7px;
	}

	.filter-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		flex-wrap: wrap;
	}

	.count {
		margin: 0;
	}

	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-sm);
	}

	.grid-item {
		display: flex;
	}

	.class-card {
		flex: 1;
		width: 100%;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 14px;
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-outline-variant);
		border-top: 2px solid var(--accent);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		text-decoration: none;
		transition: border-color var(--duration-state) var(--ease-state);
	}

	:global(:root[data-theme='dark']) .class-card {
		background-color: var(--color-surface-container-low);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .class-card {
			background-color: var(--color-surface-container-low);
		}
	}

	.class-card:hover {
		border-color: var(--color-outline);
		border-top-color: var(--accent);
	}

	.card-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.card-id {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		flex: 1;
	}

	.subj-icon {
		width: 34px;
		height: 34px;
		border-radius: var(--radius-md);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--accent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.card-text-mobile {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.card-text-desktop {
		display: none;
	}

	.course-name {
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-line-clamp: 1;
		line-clamp: 1;
		-webkit-box-orient: vertical;
	}

	.meta {
		margin: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.source-pills {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
	}

	.pill {
		padding: 2px 8px;
		border-radius: var(--radius-full);
		font-size: 11px;
		font-weight: 500;
		line-height: 14px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	.pill-outline {
		border: 1px solid var(--color-outline-variant);
	}

	.pill-filled {
		background-color: var(--color-surface-container-high);
	}

	.card-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding-top: 8px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.foot-status {
		color: var(--color-on-surface-variant);
	}

	.status-err {
		color: var(--color-error);
		font-weight: 500;
	}

	.foot-grade {
		font-size: 12px;
		font-weight: 600;
		color: var(--color-on-surface);
		white-space: nowrap;
	}

	/* Desktop & tablet: Stitch 2/3-col grid with vertical card rhythm and inline toolbar */
	@media (min-width: 768px) {
		.classes-page {
			gap: var(--space-lg);
		}

		.controls {
			flex-direction: row-reverse;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-md);
		}

		.search-box {
			width: 280px;
			flex-shrink: 0;
		}

		.filter-row {
			gap: var(--space-md);
		}

		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-md);
		}

		.class-card {
			padding: 18px 20px;
			gap: var(--space-md);
		}

		.card-text-mobile {
			display: none;
		}

		.card-text-desktop {
			display: flex;
			flex-direction: column;
			gap: 2px;
			min-width: 0;
		}

		.course-name {
			-webkit-line-clamp: 2;
			line-clamp: 2;
		}

		.pill {
			font-size: 12px;
			line-height: 16px;
		}
	}

	@media (min-width: 1120px) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
</style>
