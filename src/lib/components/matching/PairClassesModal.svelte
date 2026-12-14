<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { getClassroomStatus } from '$lib/api/classroom';
	import {
		getCourseMatching,
		updateCourseMatch,
		type CourseMatchAction,
		type CourseMatchingResponse,
		type MatchGcCourse,
		type MatchSvCourse
	} from '$lib/api/matching';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import {
		coursePairKey,
		groupCourses,
		rankSvForGc,
		svCourseMeta
	} from './helpers';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import MatchReasonsTip from './MatchReasonsTip.svelte';

	let { onClose }: { onClose: () => void } = $props();

	let data = $state<CourseMatchingResponse | null>(null);
	let loadError = $state<string | null>(null);
	/** Only looked up when there are no Classroom classes. `null` = unknown. */
	let classroomConnected = $state<boolean | null>(null);

	/** `<action>:<pair key>` of the change being saved. One at a time. */
	let busy = $state<string | null>(null);
	/** An error is shown next to the thing that failed (`where`). */
	let failure = $state<{ where: string; message: string } | null>(null);
	let announcement = $state('');
	/** Picker value per StudentVUE course id. */
	let picks = $state<Record<string, string>>({});

	/** Hidden classes don't get suggested. */
	const hiddenIds = $derived(new Set(studentVueStore.courses.filter((c) => c.hidden).map((c) => c.id)));
	const view = $derived.by(() => {
		if (!data) return null;
		return groupCourses({
			...data,
			suggestions: data.suggestions.filter(
				(s) => !hiddenIds.has(s.sv_course_id) && !hiddenIds.has(s.gc_course_id)
			)
		});
	});
	const hasSv = $derived((data?.sv_courses.length ?? 0) > 0);
	const hasGc = $derived((data?.gc_courses.length ?? 0) > 0);
	const unlinkedSv = $derived(view ? view.groups.filter((g) => g.linked.length === 0).map((g) => g.course) : []);

	async function load() {
		loadError = null;
		try {
			const res = await getCourseMatching();
			if (res.gc_courses.length === 0) {
				try {
					classroomConnected = (await getClassroomStatus()).connected;
				} catch {
					classroomConnected = null;
				}
			}
			data = res;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not load your classes.');
		}
	}

	onMount(load);

	/** Saves one change, reloads, then moves focus somewhere that still exists. */
	async function change(
		action: CourseMatchAction,
		sv: MatchSvCourse,
		gc: MatchGcCourse,
		where: string,
		focusAfter: () => HTMLElement | null | undefined
	) {
		if (busy !== null) return;
		const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		busy = `${action}:${coursePairKey({ sv_course_id: sv.id, gc_course_id: gc.id })}`;
		failure = null;
		announcement = 'Saving…';
		try {
			await updateCourseMatch(action, sv.id, gc.id);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			announcement = '';
			failure = { where, message: errorMessage(err, 'Couldn’t save that. Try again.') };
			busy = null;
			await tick();
			trigger?.focus();
			return;
		}

		announcement =
			action === 'link'
				? `Linked ${sv.name} with ${gc.name}.`
				: action === 'unlink'
					? `Unlinked ${gc.name} from ${sv.name}.`
					: `Won’t match ${sv.name} with ${gc.name}.`;
		if (action === 'link') delete picks[sv.id];

		try {
			data = await getCourseMatching();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			failure = { where, message: 'Saved, but this list couldn’t refresh. Reload the page.' };
		}
		busy = null;
		await tick();
		focusAfter()?.focus();
	}

	function resolveSuggestion(
		action: 'link' | 'reject',
		sv: MatchSvCourse,
		gc: MatchGcCourse,
		index: number
	) {
		const key = coursePairKey({ sv_course_id: sv.id, gc_course_id: gc.id });
		void change(action, sv, gc, key, () => {
			const buttons = document.querySelectorAll<HTMLElement>('[data-confirm-pair]');
			return buttons[Math.min(index, buttons.length - 1)] ?? document.getElementById('your-classes');
		});
	}

	function changeRow(action: 'link' | 'unlink', sv: MatchSvCourse, gc: MatchGcCourse) {
		void change(action, sv, gc, sv.id, () => document.getElementById(`sv-${sv.id}`));
	}

	function linkPicked(event: SubmitEvent, sv: MatchSvCourse, available: MatchGcCourse[]) {
		event.preventDefault();
		const gc = available.find((c) => c.id === picks[sv.id]);
		if (gc) changeRow('link', sv, gc);
	}

	function linkClassroomOnly(event: Event, gc: MatchGcCourse) {
		const select = event.currentTarget as HTMLSelectElement;
		const sv = unlinkedSv.find((c) => c.id === select.value);
		select.value = '';
		if (sv) void change('link', sv, gc, gc.id, () => document.getElementById('classroom-only-h'));
	}
</script>

<Modal
	title="Pair classes"
	subtitle={hasSv && hasGc
		? 'Raven found the same class in StudentVUE and Classroom. Link them so grades and assignments show up together.'
		: undefined}
	badge={view && view.suggestions.length > 0 ? `${view.suggestions.length} suggested` : undefined}
	{onClose}
>
<div class="pair-page">
	<p class="sr-only" role="status">{announcement}</p>

	{#if loadError}
		<div class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div><button type="button" class="btn btn-secondary" onclick={load}>Try again</button></div>
		</div>
	{:else if !view}
		<p class="type-body muted" role="status">Loading your classes…</p>
	{:else}
		{#if !hasGc}
			<section class="card empty" aria-labelledby="no-gc-h">
				<h2 id="no-gc-h" class="type-title">No Classroom classes yet</h2>
				{#if classroomConnected === true}
					<a href="/settings/classroom" class="btn btn-secondary">Refresh in Classroom settings</a>
				{:else}
					<a href="/settings/classroom" class="btn btn-secondary desktop-only">
						Set up Google Classroom
					</a>
					<p class="type-body muted mobile-only">Set up Google Classroom on a computer.</p>
					<a href="/settings/classroom" class="btn btn-secondary mobile-only">Open Classroom setup</a>
				{/if}
			</section>
		{/if}

		{#if !hasSv}
			<section class="card empty" aria-labelledby="no-sv-h">
				<h2 id="no-sv-h" class="type-title">No StudentVUE classes yet</h2>
				<a href="/settings" class="btn btn-secondary">Open Settings</a>
			</section>
		{/if}

		{#if view.suggestions.length > 0}
			<section class="group" aria-labelledby="suggestions-h">
				<h2 id="suggestions-h" class="type-label-md muted">Suggested</h2>
				<ul class="panel">
					{#each view.suggestions as { dto, sv, gc }, i (coursePairKey(dto))}
						{@const key = coursePairKey(dto)}
						{@const meta = svCourseMeta(sv)}
						<li class="suggestion">
							<div class="match">
								<div class="side">
									<p class="name">{sv.name}</p>
									<p class="type-body-sm muted">{['StudentVUE', meta].filter(Boolean).join(' · ')}</p>
								</div>
								<span class="joint" aria-hidden="true">↔</span>
								<div class="side">
									<p class="name">{gc.name}</p>
									<p class="type-body-sm muted">
										{['Classroom', gc.room ? `Room ${gc.room}` : ''].filter(Boolean).join(' · ')}
									</p>
								</div>
							</div>
							<div class="suggestion-foot">
								{#if dto.reasons.length > 0}
									<MatchReasonsTip
										reasons={dto.reasons}
										label={`Why ${sv.name} and ${gc.name} were suggested`}
									/>
								{/if}
								<div class="actions">
									<button
										type="button"
										class="btn btn-secondary btn-sm"
										disabled={busy !== null}
										aria-busy={busy === `reject:${key}`}
										onclick={() => resolveSuggestion('reject', sv, gc, i)}
									>
										{busy === `reject:${key}` ? 'Saving…' : 'Not a match'}<span class="sr-only"
											>: {sv.name} and {gc.name}</span
										>
									</button>
									<button
										type="button"
										class="btn btn-primary btn-sm"
										data-confirm-pair
										disabled={busy !== null}
										aria-busy={busy === `link:${key}`}
										onclick={() => resolveSuggestion('link', sv, gc, i)}
									>
										{busy === `link:${key}` ? 'Linking…' : 'Link'}<span class="sr-only"
											>: {sv.name} and {gc.name}</span
										>
									</button>
								</div>
							</div>
							{#if failure?.where === key}
								<div class="alert-error" role="alert">{failure.message}</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if hasSv && hasGc}
			<section class="group" aria-labelledby="your-classes">
				<h2 id="your-classes" class="type-label-md muted" tabindex="-1">Your classes</h2>
				<ul class="panel">
					{#each view.groups as { course, linked, available } (course.id)}
						{@const meta = svCourseMeta(course)}
						<li class="row">
							<div class="course">
								<span class="class-dot" style:background-color={resolveClassColorVar(course.id, course.name, privacyStore.classColors)} aria-hidden="true"
								></span>
								<div class="side">
									<h3 id={`sv-${course.id}`} class="name" tabindex="-1">{course.name}</h3>
									{#if meta}
										<p class="type-body-sm muted">{meta}</p>
									{/if}
								</div>
							</div>

							<div class="pairing">
								{#if linked.length > 0}
									<ul class="chips" aria-label={`Classroom classes linked to ${course.name}`}>
										{#each linked as { course: gc, source } (gc.id)}
											{@const unlinking =
												busy ===
												`unlink:${coursePairKey({ sv_course_id: course.id, gc_course_id: gc.id })}`}
											<li class="chip">
												<div class="side">
													<p class="chip-name">{gc.name}</p>
													<p class="type-label-md muted">
														{source === 'auto' ? 'Linked · Auto' : 'Linked'}
													</p>
												</div>
												<button
													type="button"
													class="btn btn-ghost btn-sm"
													disabled={busy !== null}
													aria-busy={unlinking}
													onclick={() => changeRow('unlink', course, gc)}
												>
													{unlinking ? 'Unlinking…' : 'Unlink'}<span class="sr-only">
														{gc.name} from {course.name}</span
													>
												</button>
											</li>
										{/each}
									</ul>
								{/if}

								{#if linked.length === 0 && available.length > 0}
									<form class="picker" onsubmit={(e) => linkPicked(e, course, available)}>
										<label class="sr-only" for={`pick-${course.id}`}>
											Classroom class for {course.name}
										</label>
										<select
											id={`pick-${course.id}`}
											class="select"
											disabled={busy !== null}
											bind:value={() => picks[course.id] ?? '', (v) => (picks[course.id] = v)}
										>
											<option value="">No Classroom class</option>
											{#each available as gc (gc.id)}
												<option value={gc.id}>{gc.name}{gc.room ? ` · Room ${gc.room}` : ''}</option>
											{/each}
										</select>
										<button
											type="submit"
											class="btn btn-secondary"
											disabled={busy !== null || !available.some((g) => g.id === picks[course.id])}
										>
											Link<span class="sr-only"> to {course.name}</span>
										</button>
									</form>
								{/if}
							</div>

							{#if failure?.where === course.id}
								<div class="alert-error row-error" role="alert">{failure.message}</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if view.classroomOnly.length > 0}
			<section class="group" aria-labelledby="classroom-only-h">
				<h2 id="classroom-only-h" class="type-label-md muted" tabindex="-1">Classroom only</h2>
				<ul class="panel">
					{#each view.classroomOnly as gc (gc.id)}
						<li class="only">
							<div class="only-info">
								<span class="class-dot" style:background-color={resolveClassColorVar(gc.id, gc.name, privacyStore.classColors)} aria-hidden="true"></span>
								<div class="side">
									<a href={`/classes/${encodeURIComponent(gc.id)}`} class="only-link">{gc.name}</a>
									<p class="type-body-sm muted">
										{['Classroom', gc.room ? `Room ${gc.room}` : ''].filter(Boolean).join(' · ')}
									</p>
								</div>
							</div>
							{#if unlinkedSv.length > 0}
								<select
									class="select only-select"
									aria-label={`Link ${gc.name} to StudentVUE class`}
									disabled={busy !== null}
									onchange={(e) => linkClassroomOnly(e, gc)}
								>
									<option value="">Link to…</option>
									{#each data ? rankSvForGc(gc.id, unlinkedSv, data) : unlinkedSv as sv (sv.id)}
										<option value={sv.id}>{sv.name}{sv.period ? ` (P${sv.period})` : ''}</option>
									{/each}
								</select>
							{/if}
							{#if failure?.where === gc.id}
								<div class="alert-error row-error" role="alert">{failure.message}</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>

	{#snippet footer(close)}
		<button type="button" class="btn btn-primary" onclick={close}>Done</button>
	{/snippet}
</Modal>

<style>
	.pair-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	h3,
	p {
		margin: 0;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.panel {
		container-type: inline-size;
		min-width: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.suggestion,
	.row,
	.only {
		padding: 12px 14px;
	}

	.suggestion + .suggestion,
	.row + .row,
	.only + .only {
		border-top: 1px solid var(--color-outline-variant);
	}

	.side {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.name {
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		line-height: 21px;
	}

	.suggestion {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.match {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.joint {
		display: none;
		color: var(--color-on-surface-variant);
	}

	.suggestion-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
		margin-left: auto;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.course {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		min-width: 0;
	}

	.course .class-dot {
		margin-top: 7px;
	}

	.pairing {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.chips {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.chip {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
		padding: 4px 4px 4px 12px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.chip-name {
		font-weight: 500;
	}

	.chip .btn {
		flex-shrink: 0;
	}

	.picker {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-sm);
	}

	.picker .select {
		text-overflow: ellipsis;
	}

	.row-error {
		grid-column: 1 / -1;
	}

	/* Wide enough for the pairing to read across: StudentVUE on the left, Classroom on the right. */
	@container (min-width: 560px) {
		.match {
			grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
			align-items: center;
			gap: var(--space-md);
		}

		.joint {
			display: inline;
		}

		.row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
			column-gap: var(--space-lg);
		}
	}

	.only {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
	}

	.only-info {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		flex: 1 1 180px;
	}

	.only-link {
		display: inline-block;
		color: var(--color-on-surface);
		font-weight: 600;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	.only-link:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.only-select {
		width: auto;
		max-width: 100%;
		flex: 0 1 220px;
	}

	.mobile-only {
		display: inline-flex;
	}

	p.mobile-only {
		display: block;
	}

	.desktop-only {
		display: none;
	}

	@media (min-width: 768px) {
		.desktop-only {
			display: inline-flex;
		}

		.mobile-only,
		p.mobile-only {
			display: none;
		}
	}
</style>
