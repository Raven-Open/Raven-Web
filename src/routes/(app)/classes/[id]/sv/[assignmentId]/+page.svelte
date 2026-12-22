<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
	import {
		getCourseGrades,
		type AssignmentHistoryEntry,
		type CourseGradesResponse,
		type SvAssignment
	} from '$lib/api/studentvue';
	import {
		assignmentPair,
		getAssignmentMatching,
		updateAssignmentMatch,
		withAssignmentLinked,
		withoutAssignmentPair,
		type AssignmentLinkDto,
		type AssignmentMatchingResponse
	} from '$lib/api/matching';
	import { voteTestItem } from '$lib/api/today';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import ManualAssignmentLink from '$lib/components/matching/ManualAssignmentLink.svelte';
	import { rankAssignmentCandidates } from '$lib/components/matching/helpers';
	import { isEffectiveTest, toSchoolDateKey } from '$lib/components/today/weekAhead';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { assignmentTitle, formatDate, formatPoints } from '$lib/format';
	import { formatPenaltyPercent } from '$lib/components/grades/helpers';
	import { formatAssignmentScore } from '$lib/grades/assignmentScore';
	import { findIgnoredDueItemId, inferCourseIdFromItemId } from '$lib/due/ignored';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { itemTitleTransitionName, resolveClassColorVar } from '$lib/styles/classColors';

	const courseId = $derived(page.params.id ?? '');
	const assignmentId = $derived(page.params.assignmentId ?? '');

	let detail = $state<CourseGradesResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notFound = $state(false);
	let matching = $state<AssignmentMatchingResponse | null>(null);
	let gcTitles = $state<Record<string, { title: string; due_at: string | null }>>({});
	let voting = $state(false);
	let localIsTestOverride = $state<boolean | null>(null);
	let unlinking = $state(false);
	let matchError = $state<string | null>(null);

	let token = 0;

	const sv = $derived<SvAssignment | null>(
		detail?.assignments.find((a) => a.gradebook_id === assignmentId) ?? null
	);
	const course = $derived(studentVueStore.courses.find((c) => c.id === courseId) ?? null);
	const accentVar = $derived(
		course ? resolveClassColorVar(course.id, course.name, privacyStore.classColors) : null
	);
	const title = $derived(sv ? assignmentTitle(sv.name) : '');
	const itemId = $derived(sv ? `sv:${courseId}:${sv.gradebook_id}` : '');

	const serverIsTest = $derived.by(() => {
		if (!sv) return false;
		return isEffectiveTest(
			{ id: itemId, title: sv.name, category_name: sv.category },
			detail?.test_signals
		);
	});
	const isTest = $derived(localIsTestOverride ?? serverIsTest);

	const linkedPair = $derived<AssignmentLinkDto | null>(
		matching?.links.find((l) => l.sv_course_id === courseId && l.sv_assignment_id === assignmentId) ??
			null
	);

	const ungraded = $derived(
		sv !== null &&
			(sv.points_earned === null || Number.isNaN(sv.points_earned)) &&
			(!sv.score || sv.score.trim() === '')
	);
	const canIgnoreInDue = $derived.by(() => {
		if (!sv) return false;
		if (sv.is_missing) return true;
		if (!ungraded || !sv.due_date) return false;
		if (linkedPair || Boolean(sv.google_assignment_url)) return false;
		const dueKey = toSchoolDateKey(sv.due_date);
		const todayKey = toSchoolDateKey(new Date().toISOString());
		return Boolean(dueKey && todayKey && dueKey < todayKey);
	});
	const linkedItems = $derived(linkedPair ? [linkedPair] : []);
	const ignoredItemId = $derived(
		itemId ? findIgnoredDueItemId(itemId, linkedItems, (id) => ignoredDueStore.isIgnored(id)) : null
	);
	const ignored = $derived(ignoredItemId !== null);

	// The same formatter as the grades table and the Classroom link badge, so all three agree.
	const scoreDisplay = $derived(
		sv
			? formatAssignmentScore({
					score: sv.score,
					pointsEarned: sv.points_earned,
					pointsPossible: sv.points_possible,
					percent: sv.percent
				})
			: null
	);
	const scoreLabel = $derived(scoreDisplay?.points ?? '—');
	const percentLabel = $derived(scoreDisplay?.percentLabel || null);
	const penaltyLabel = $derived(sv ? formatPenaltyPercent(sv.penalty_pct) : null);

	const historyEntries = $derived.by(() => {
		const list = sv?.history ?? [];
		if (list.length < 2) return [];
		return [...list].sort((a, b) => b.date.localeCompare(a.date));
	});

	function formatHistoryScore(entry: AssignmentHistoryEntry): string {
		const raw = entry.score?.trim();
		if (raw) return raw;
		if (entry.points_earned !== null && entry.points_possible !== null) {
			return `${formatPoints(entry.points_earned)} / ${formatPoints(entry.points_possible)}`;
		}
		if (entry.points_earned !== null) return formatPoints(entry.points_earned);
		return '—';
	}

	const gcCandidates = $derived.by(() => {
		if (!matching || !sv) return [];
		const map = new Map<string, { id: string; label: string; meta: string | null }>();
		for (const s of matching.suggestions) {
			const id = JSON.stringify([s.gc_course_id, s.gc_coursework_id]);
			if (!map.has(id)) {
				map.set(id, {
					id,
					label: s.gc_title,
					meta: s.gc_due_at ? `Due ${formatDate(s.gc_due_at)}` : null
				});
			}
		}
		for (const [id, info] of Object.entries(gcTitles)) {
			if (!map.has(id)) {
				map.set(id, {
					id,
					label: info.title,
					meta: info.due_at ? `Due ${formatDate(info.due_at)}` : null
				});
			}
		}
		// Keep ranking aligned with Classroom's matching helper.
		return rankAssignmentCandidates(assignmentId, [...map.values()], matching);
	});

	async function loadMatching(c: string) {
		const mine = token;
		try {
			const res = await getAssignmentMatching(c);
			if (mine !== token) return;
			matching = res;
			const nextTitles: Record<string, { title: string; due_at: string | null }> = {};
			for (const s of res.suggestions) {
				nextTitles[JSON.stringify([s.gc_course_id, s.gc_coursework_id])] = {
					title: s.gc_title,
					due_at: s.gc_due_at
				};
			}
			gcTitles = nextTitles;
		} catch (err) {
			if (mine === token) await redirectIfUnauthorized(err);
		}
	}

	async function load(c: string, a: string) {
		const mine = ++token;
		error = null;
		notFound = false;
		localIsTestOverride = null;
		matchError = null;
		matching = null;
		const cached = studentVueStore.getCachedDetail(c);
		if (cached) {
			detail = cached;
			const found = cached.assignments.some((x) => x.gradebook_id === a);
			if (found && !studentVueStore.isDetailStale(c)) {
				loading = false;
				void loadMatching(c);
				return;
			}
		} else {
			detail = null;
		}
		loading = !cached;
		const epoch = studentVueStore.cacheEpoch();
		try {
			const res = await getCourseGrades(c);
			if (mine !== token) return;
			detail = res;
			studentVueStore.cacheDetail(c, res, epoch);
			if (!res.assignments.some((x) => x.gradebook_id === a)) {
				notFound = true;
			} else {
				void loadMatching(c);
			}
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (detail && detail.assignments.some((x) => x.gradebook_id === a)) {
				uiStore.showStaleToast("Couldn't refresh assignment — showing saved copy.");
				return;
			}
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else error = errorMessage(err, 'Could not load this assignment.');
		} finally {
			if (mine === token) loading = false;
		}
	}

	$effect(() => {
		const c = courseId;
		const a = assignmentId;
		if (!c || !a) return;
		void studentVueStore.syncVersion;
		untrack(() => void load(c, a));
	});

	$effect(() => {
		if (title) {
			uiStore.crumbLeaf = title;
		}
		return () => {
			uiStore.crumbLeaf = null;
		};
	});

	async function toggleTestType() {
		if (!sv || voting) return;
		const nextVote: -1 | 1 = isTest ? -1 : 1;
		const prev = localIsTestOverride;
		localIsTestOverride = nextVote === 1;
		voting = true;
		try {
			await voteTestItem(itemId, nextVote);
			await todayStore.load(true);
		} catch (err) {
			localIsTestOverride = prev;
			if (await redirectIfUnauthorized(err)) return;
			uiStore.showToast({ message: errorMessage(err, "Couldn't save assignment type.") });
		} finally {
			voting = false;
		}
	}

	function handleIgnoreInDue() {
		if (!itemId) return;
		void ignoredDueStore.ignore(itemId, { courseId });
		uiStore.showToast({
			message: 'Ignored in Due.',
			undoLabel: 'Undo',
			onUndo: () => {
				void ignoredDueStore.restore(itemId, { courseId });
			}
		});
	}

	function handleUnignoreInDue() {
		const targetId = ignoredItemId ?? itemId;
		if (!targetId) return;
		const targetCourseId = inferCourseIdFromItemId(targetId) || courseId;
		void ignoredDueStore.restore(targetId, { courseId: targetCourseId });
		uiStore.showToast({ message: 'Restored to Due.' });
	}

	async function handleUnlink() {
		if (!linkedPair || !matching || unlinking) return;
		unlinking = true;
		matchError = null;
		const pair = assignmentPair(linkedPair);
		try {
			await updateAssignmentMatch({ action: 'unlink', ...pair });
			matching = withoutAssignmentPair(matching, pair);
			uiStore.showToast({ message: 'Unlinked Classroom assignment.' });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			matchError = errorMessage(err, "Couldn't unlink assignment.");
		} finally {
			unlinking = false;
		}
	}

	async function handleManualLink(candidateId: string) {
		if (!matching || !sv) return;
		const [gcCourseId, gcWorkId] = JSON.parse(candidateId) as [string, string];
		const pair = assignmentPair({
			sv_course_id: courseId,
			sv_assignment_id: sv.gradebook_id,
			gc_course_id: gcCourseId,
			gc_coursework_id: gcWorkId
		});
		await updateAssignmentMatch({ action: 'confirm', ...pair });
		matching = withAssignmentLinked(matching, pair, {
			name: sv.name,
			due_date: sv.due_date,
			score: sv.score,
			points_earned: sv.points_earned,
			points_possible: sv.points_possible,
			percent: sv.percent,
			is_missing: sv.is_missing,
			is_late: sv.is_late,
			is_excused: sv.is_excused
		});
		uiStore.showToast({ message: 'Linked Classroom assignment.' });
	}
</script>

<svelte:head>
	<title>{title ? `${title} · Raven` : 'Assignment · Raven'}</title>
</svelte:head>

<div class="page">
	{#if loading && !sv}
		<Skeleton variant="card" count={2} label="Loading assignment" />
	{:else if error}
		<div role="alert">
			<EmptyState
				offline
				message="Assignment isn't available right now"
				detail={error}
				actionLabel="Try again"
				onAction={() => load(courseId, assignmentId)}
			/>
		</div>
	{:else if notFound || !sv}
		<EmptyState message="Assignment not found" detail="It may have been removed from StudentVUE." />
	{:else}
		<header class="head">
			<h1 class="title" style:view-transition-name={itemTitleTransitionName('sv', assignmentId)}>{title}</h1>
			<p class="meta">
				<span class="class-chip">
					{#if accentVar}
						<span class="class-dot" style:background-color={accentVar} aria-hidden="true"></span>
					{/if}
					<span>{detail?.class_name ?? course?.name ?? 'Class'}</span>
				</span>
				{#if sv.category}
					<span class="badge">{sv.category}</span>
				{/if}
			</p>
		</header>

		<section class="card score-card" aria-label="Score and details">
			<div class="score-row">
				<div class="score-main">
					<span class="score-value">
						<GradeValue value={scoreLabel} ariaLabel="Reveal score" />
					</span>
					{#if percentLabel}
						<span class="score-pct tabular-nums">
							<GradeValue value={percentLabel} ariaLabel="Reveal percent" />
						</span>
					{/if}
				</div>

				<div class="status-pills">
					{#if sv.is_missing}
						<span class="badge badge-error">Missing</span>
					{/if}
					{#if sv.is_late}
						<span class="badge">Late</span>
					{/if}
					{#if sv.is_excused}
						<span class="badge">Excused</span>
					{/if}
					{#if sv.is_dropped}
						<span class="badge">Dropped</span>
					{/if}
					{#if sv.is_extra_credit}
						<span class="badge">Extra credit</span>
					{/if}
				</div>
			</div>

			<dl class="facts">
				{#if sv.assigned_date}
					<div class="fact">
						<dt>Assigned</dt>
						<dd class="tabular-nums">{formatDate(sv.assigned_date, true)}</dd>
					</div>
				{/if}
				{#if sv.due_date}
					<div class="fact">
						<dt>Due</dt>
						<dd class="tabular-nums">{formatDate(sv.due_date, true)}</dd>
					</div>
				{/if}
				{#if sv.weight !== null && sv.weight !== 1}
					<div class="fact">
						<dt>Weight</dt>
						<dd class="tabular-nums">{formatPoints(sv.weight)}×</dd>
					</div>
				{/if}
				{#if penaltyLabel}
					<div class="fact">
						<dt>Penalty</dt>
						<dd class="tabular-nums">{penaltyLabel}</dd>
					</div>
				{/if}
			</dl>

			{#if sv.notes}
				<div class="notes">
					<p class="notes-label">Notes</p>
					<p class="notes-text">{sv.notes}</p>
				</div>
			{/if}

			<div class="controls">
				<div class="type-switcher">
					<span class="type-label-md muted">Type</span>
					<button
						type="button"
						class="belt-btn"
						class:is-test={isTest}
						aria-pressed={isTest}
						disabled={voting}
						aria-label={`Assignment type: ${isTest ? 'Test' : 'Assignment'}. Switch to ${isTest ? 'Assignment' : 'Test'}`}
						onclick={toggleTestType}
					>
						<span class="belt-window" aria-hidden="true">
							<span class="belt-track" class:shifted={isTest}>
								<span class="belt-sign belt-assignment">Assignment</span>
								<span class="belt-sign belt-test">Test</span>
							</span>
						</span>
					</button>
				</div>

				{#if ignored}
					<button type="button" class="btn btn-ghost btn-sm" onclick={handleUnignoreInDue}>
						Unignore in Due
					</button>
				{:else if canIgnoreInDue}
					<button type="button" class="btn btn-ghost btn-sm" onclick={handleIgnoreInDue}>
						Ignore in Due
					</button>
				{/if}
			</div>
		</section>

		{#if historyEntries.length >= 2}
			<section class="card history-card" aria-labelledby="sv-history-h">
				<h2 id="sv-history-h" class="section-heading">Score history</h2>
				<ul class="history-list">
					{#each historyEntries as entry (entry.date)}
						{@const entryScore = formatHistoryScore(entry)}
						{@const entryNotes = entry.notes?.trim() || null}
						<li class="history-row">
							<div class="history-main">
								<span class="history-date tabular-nums">{formatDate(entry.date, true)}</span>
								<span class="history-score tabular-nums">
									<GradeValue value={entryScore} ariaLabel="Reveal score" />
								</span>
							</div>
							{#if entryNotes}
								<p class="history-notes">{entryNotes}</p>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if matching && matching.linked_courses.length > 0}
			<section class="card pair-card" aria-labelledby="sv-pair-h">
				<h2 id="sv-pair-h" class="section-heading">Google Classroom</h2>
				{#if matchError}
					<div class="alert-error" role="alert">{matchError}</div>
				{/if}
				{#if linkedPair}
					<div class="linked-row">
						<a
							class="linked-link"
							href={`/classes/${encodeURIComponent(linkedPair.gc_course_id)}/assignments/${encodeURIComponent(linkedPair.gc_coursework_id)}`}
						>
							Open linked Classroom assignment <span aria-hidden="true">→</span>
						</a>
						<button
							type="button"
							class="btn btn-secondary btn-sm"
							disabled={unlinking}
							onclick={handleUnlink}
						>
							{unlinking ? 'Unlinking…' : 'Unlink'}
						</button>
					</div>
				{:else if gcCandidates.length > 0}
					<ManualAssignmentLink
						candidates={gcCandidates}
						placeholder="Pair with Classroom assignment…"
						onLink={handleManualLink}
					/>
				{:else}
					<p class="muted pair-empty">No suggested Classroom assignment to link right now.</p>
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		max-width: 820px;
		width: 100%;
	}

	.head {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.title {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(22px, 3vw, 28px);
		font-weight: 700;
		line-height: 1.2;
		color: var(--color-on-surface);
		text-wrap: balance;
		overflow-wrap: anywhere;
	}

	.meta {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.class-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
	}

	.class-dot {
		width: 8px;
		min-height: 8px;
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.score-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.score-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
	}

	.score-main {
		display: flex;
		align-items: baseline;
		gap: var(--space-sm);
	}

	.score-value {
		font-family: var(--font-display);
		font-size: clamp(26px, 4vw, 34px);
		font-weight: 700;
		line-height: 1.15;
		color: var(--color-on-surface);
	}

	.score-pct {
		font-size: 16px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.status-pills {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: var(--space-sm) var(--space-md);
		margin: 0;
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.fact {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.fact dt {
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.fact dd {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.notes {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.notes-label {
		margin: 0;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.notes-text {
		margin: 0;
		font-size: 14px;
		line-height: 1.5;
		max-width: 65ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--color-on-surface);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.type-switcher {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.belt-btn {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0;
		border: 0;
		background: transparent;
		font-family: var(--font-sans);
		cursor: pointer;
	}

	.belt-btn:disabled {
		opacity: 0.65;
		cursor: default;
	}

	.belt-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.belt-btn:active .belt-window {
		transform: scale(var(--press-scale));
	}

	.belt-window {
		display: block;
		width: 108px;
		overflow: hidden;
		position: relative;
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.belt-track {
		display: flex;
		width: 200%;
		transform: translateX(0%);
		transition: transform var(--duration-enter) var(--ease-enter);
	}

	.belt-track.shifted {
		transform: translateX(-50%);
	}

	.belt-sign {
		flex: 0 0 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 30px;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}

	.belt-assignment {
		color: var(--color-on-surface-variant);
		background-color: var(--color-surface-container);
	}

	.belt-test {
		color: var(--color-primary);
		background-color: var(--color-secondary-container);
	}

	.history-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.history-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.history-list > li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.history-row {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		padding: var(--space-sm) 0;
	}

	.history-row:first-child {
		padding-top: 0;
	}

	.history-row:last-child {
		padding-bottom: 0;
	}

	.history-main {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.history-date {
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.history-score {
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.history-notes {
		margin: 0;
		font-size: 13px;
		line-height: 1.45;
		max-width: 65ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--color-on-surface-variant);
	}

	.pair-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.section-heading {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		color: var(--color-on-surface);
	}

	.linked-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.linked-link {
		font-size: 14px;
		font-weight: 500;
		color: var(--color-primary);
		text-decoration: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.linked-link:hover {
			text-decoration: underline;
			text-underline-offset: 2px;
		}
	}

	.linked-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.pair-empty {
		margin: 0;
		font-size: 13px;
	}

	@media (prefers-reduced-motion: reduce) {
		.belt-track,
		.belt-window {
			transition: none;
		}
		.belt-btn:active .belt-window {
			transform: none;
		}
	}
</style>
