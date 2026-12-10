<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
	import {
		getCourseGrades,
		type CourseGradesResponse,
		type CourseListItem,
		type SvAssignment
	} from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import AnnouncementsPanel from '$lib/components/classroom/AnnouncementsPanel.svelte';
	import ClassroomUnlinked from '$lib/components/classroom/ClassroomUnlinked.svelte';
	import ClassworkPanel from '$lib/components/classroom/ClassworkPanel.svelte';
	import { isClassroomCourse } from '$lib/components/classroom/helpers';
	import {
		applyHypothetical,
		calculateGrade,
		toCalcAssignment,
		type AssignmentStatus,
		type CalcAssignment,
		type HypotheticalAddition,
		type HypotheticalEdit
	} from '$lib/grades/calcs';
	import { accentVar } from '$lib/classes/accent';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { formatDate, formatDelta, formatPercent, formatPoints } from '$lib/format';

	type Filter = 'all' | 'missing' | 'graded' | 'ungraded';
	type TabId = 'grades' | 'classwork' | 'announcements';

	const svTabs: { id: TabId; label: string }[] = [
		{ id: 'grades', label: 'Grades' },
		{ id: 'classwork', label: 'Classwork' },
		{ id: 'announcements', label: 'Announcements' }
	];
	// Classroom-only classes have no StudentVUE grades, so they get just the Classroom tabs.
	const gcTabs = svTabs.filter((t) => t.id !== 'grades');
	const filters: { value: Filter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'missing', label: 'Missing' },
		{ value: 'graded', label: 'Graded' },
		{ value: 'ungraded', label: 'Ungraded' }
	];

	const courseId = $derived(page.params.id ?? '');

	let data = $state<CourseGradesResponse | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let notFound = $state(false);
	let periodChoice = $state<string | null>(null);

	let tab = $state<TabId>('grades');
	/** Set when this class comes from Google Classroom only (no grades to load). */
	let gcCourse = $state<CourseListItem | null>(null);
	const tabs = $derived(gcCourse ? gcTabs : svTabs);
	// Classwork and announcements load only once their tab has been opened (bandwidth rule).
	let classworkSeen = $state(false);
	let announcementsSeen = $state(false);
	$effect(() => {
		if (tab === 'classwork') classworkSeen = true;
		else if (tab === 'announcements') announcementsSeen = true;
	});
	const svCourseRow = $derived(studentVueStore.courses.find((c) => c.id === courseId) ?? null);
	let filter = $state<Filter>('all');

	let hypoOn = $state(false);
	let edits = $state<Record<string, HypotheticalEdit>>({});
	let additions = $state<HypotheticalAddition[]>([]);
	let announcement = $state('');
	let nextAddedId = 1;

	let newName = $state('');
	let newCategory = $state('');
	let newEarned = $state('');
	let newPossible = $state('');
	let newExtra = $state(false);
	let addError = $state<string | null>(null);

	// ---- Loading ----

	let loadToken = 0;

	async function load(id: string, period: string | null) {
		const token = ++loadToken;
		loading = true;
		loadError = null;
		notFound = false;
		try {
			const res = await getCourseGrades(id, period);
			if (token !== loadToken) return;
			data = res;
			periodChoice = res.active_period_gu;
			newCategory = res.categories[0]?.id ?? '';
		} catch (err) {
			if (token !== loadToken) return;
			if (await redirectIfUnauthorized(err)) return;
			data = null;
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else loadError = errorMessage(err, 'Could not load this class.');
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	$effect(() => {
		const id = courseId;
		if (!id) return;
		resetHypothetical(false);
		hypoOn = false;
		tab = 'grades';
		filter = 'all';
		data = null;
		gcCourse = null;
		classworkSeen = false;
		announcementsSeen = false;
		untrack(() => void start(id));
	});

	/** Works out whether this is a Classroom-only class before asking for StudentVUE grades. */
	async function start(id: string) {
		if (!studentVueStore.loaded) {
			loading = true;
			try {
				await studentVueStore.refresh();
			} catch (err) {
				if (await redirectIfUnauthorized(err)) return;
				// Fall through: the grades request below reports its own error.
			}
			if (id !== courseId) return;
		}
		const course = studentVueStore.courses.find((c) => c.id === id);
		if (isClassroomCourse(course)) {
			++loadToken;
			gcCourse = course ?? null;
			tab = 'classwork';
			loading = false;
			loadError = null;
			notFound = false;
			return;
		}
		await load(id, null);
	}

	function changePeriod(value: string) {
		periodChoice = value;
		resetHypothetical(false);
		void load(courseId, value);
	}

	// ---- Calculations ----

	const calcCategories = $derived(
		data?.categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight, dropScores: c.drop_scores })) ?? []
	);
	const baseAssignments = $derived<CalcAssignment[]>(data?.assignments.map(toCalcAssignment) ?? []);
	const baseById = $derived(new Map(baseAssignments.map((a) => [a.id, a])));
	const svById = $derived(new Map<string, SvAssignment>((data?.assignments ?? []).map((a) => [a.gradebook_id, a])));
	const calcOptions = $derived({
		isWeightingOn: data?.is_weighting_on ?? false,
		roundingOn: data?.percentage_rounding_on ?? false,
		roundingPlaces: data?.percentage_rounding_places ?? 0
	});

	const real = $derived(calculateGrade(calcCategories, baseAssignments, calcOptions));
	const hypoAssignments = $derived(applyHypothetical(baseAssignments, edits, additions));
	const hypo = $derived(hypoOn ? calculateGrade(calcCategories, hypoAssignments, calcOptions) : null);
	const changed = $derived(Object.keys(edits).length > 0 || additions.length > 0);
	const showHypo = $derived(hypoOn && changed && hypo !== null);
	const delta = $derived(
		showHypo && hypo && hypo.percent !== null && real.percent !== null ? hypo.percent - real.percent : null
	);
	const canHypo = $derived((data?.assignments.length ?? 0) > 0 || (data?.categories.length ?? 0) > 0);

	interface CategoryRow {
		id: string;
		name: string;
		weight: number | null;
		dropScores: number;
		percent: number | null;
		earned: number | null;
		possible: number | null;
		hypoPercent: number | null;
		hypoEarned: number;
		hypoPossible: number;
		differs: boolean;
	}

	const categoryRows = $derived.by<CategoryRow[]>(() => {
		if (!data) return [];
		const live = hypo ?? real;
		const rows: CategoryRow[] = [];
		for (const lc of live.categories) {
			const sv = data.categories.find((c) => c.id === lc.id);
			const rc = real.categories.find((c) => c.id === lc.id);
			if (!sv && lc.counted === 0 && lc.droppedIds.length === 0) continue;
			const differs =
				showHypo &&
				rc !== undefined &&
				((lc.percent === null) !== (rc.percent === null) ||
					(lc.percent !== null && rc.percent !== null && Math.abs(lc.percent - rc.percent) > 0.005));
			rows.push({
				id: lc.id,
				name: lc.name,
				weight: sv ? sv.weight : null,
				dropScores: lc.dropScores,
				percent: sv ? sv.percent : (rc?.percent ?? null),
				earned: sv ? sv.points_earned : (rc?.earned ?? null),
				possible: sv ? sv.points_possible : (rc?.possible ?? null),
				hypoPercent: lc.percent,
				hypoEarned: lc.earned,
				hypoPossible: lc.possible,
				differs
			});
		}
		return rows;
	});

	interface Row {
		id: string;
		name: string;
		category: string | null;
		due: string | null;
		sv: SvAssignment | null;
		calc: CalcAssignment;
		status: AssignmentStatus;
		added: boolean;
		edited: boolean;
	}

	const rows = $derived.by<Row[]>(() => {
		if (!data) return [];
		const source = hypoOn ? hypoAssignments : baseAssignments;
		const results = (hypo ?? real).assignments;
		const addedIds = new Set(additions.map((a) => a.id));
		const categoryName = new Map(data.categories.map((c) => [c.id, c.name]));
		const list: Row[] = source.map((calc) => {
			const sv = svById.get(calc.id) ?? null;
			return {
				id: calc.id,
				name: calc.name,
				category: sv?.category ?? (calc.categoryId ? (categoryName.get(calc.categoryId) ?? null) : null),
				due: sv?.due_date ?? null,
				sv,
				calc,
				status: results[calc.id]?.status ?? 'ungraded',
				added: hypoOn && addedIds.has(calc.id),
				edited: hypoOn && edits[calc.id] !== undefined
			};
		});
		const added = list.filter((r) => r.added);
		const rest = list
			.filter((r) => !r.added)
			.sort((a, b) => {
				if (a.due && b.due) return b.due.localeCompare(a.due);
				if (a.due) return -1;
				if (b.due) return 1;
				return 0;
			});
		return [...added.reverse(), ...rest];
	});

	function matchesFilter(r: Row, f: Filter): boolean {
		switch (f) {
			case 'missing':
				return r.calc.isMissing;
			case 'graded':
				return !r.calc.isMissing && (r.status === 'counted' || r.status === 'dropped');
			case 'ungraded':
				return r.status === 'ungraded' && !r.calc.isMissing;
			default:
				return true;
		}
	}

	const visibleRows = $derived(rows.filter((r) => matchesFilter(r, filter)));

	function isDropped(r: Row): boolean {
		return hypoOn ? r.status === 'dropped' : (r.sv?.is_dropped ?? false);
	}

	// ---- Hypothetical edits ----

	function parseNum(raw: string): number | null | undefined {
		const t = raw.trim();
		if (t === '') return null;
		const n = Number(t);
		return Number.isFinite(n) && n >= 0 ? n : undefined;
	}

	function patchEdit(id: string, patch: HypotheticalEdit) {
		const base = baseById.get(id);
		if (!base) return;
		const next: HypotheticalEdit = { ...edits[id], ...patch };
		if (next.earned !== undefined && next.earned === base.pointsEarned) delete next.earned;
		if (next.possible !== undefined && next.possible === base.pointsPossible) delete next.possible;
		if (next.excused !== undefined && next.excused === base.isExcused) delete next.excused;
		if (next.missing !== undefined && next.missing === base.isMissing) delete next.missing;
		if (Object.keys(next).length === 0) {
			const { [id]: _removed, ...rest } = edits;
			edits = rest;
		} else {
			edits = { ...edits, [id]: next };
		}
	}

	function onEarned(r: Row, raw: string) {
		const value = parseNum(raw);
		if (value === undefined) return;
		if (r.added) {
			const item = additions.find((a) => a.id === r.id);
			if (item) item.earned = value ?? 0;
		} else {
			patchEdit(r.id, { earned: value });
		}
	}

	function onPossible(r: Row, raw: string) {
		const value = parseNum(raw);
		if (value === undefined) return;
		if (r.added) {
			const item = additions.find((a) => a.id === r.id);
			if (item) item.possible = value ?? 0;
		} else {
			patchEdit(r.id, { possible: value });
		}
	}

	function toggleExcused(r: Row) {
		patchEdit(r.id, { excused: !r.calc.isExcused });
		announceResult(`${r.name} ${!r.calc.isExcused ? 'excused' : 'no longer excused'}.`);
	}

	function toggleMissing(r: Row) {
		patchEdit(r.id, { missing: !r.calc.isMissing });
		announceResult(`${r.name} ${!r.calc.isMissing ? 'marked missing' : 'no longer missing'}.`);
	}

	function deleteAdded(r: Row) {
		additions = additions.filter((a) => a.id !== r.id);
		announceResult(`Removed ${r.name}.`);
	}

	function resultSentence(): string {
		if (!hypo || hypo.percent === null) return 'No hypothetical grade yet.';
		const d = delta === null ? '' : `, ${formatDelta(delta)} points from your real grade`;
		return `Hypothetical grade ${formatPercent(hypo.percent)}${d}.`;
	}

	function announceResult(prefix = '') {
		announcement = `${prefix} ${resultSentence()}`.trim();
	}

	function resetHypothetical(announce = true) {
		edits = {};
		additions = [];
		addError = null;
		newName = '';
		newEarned = '';
		newPossible = '';
		newExtra = false;
		if (announce) announcement = 'Hypothetical changes reset to your real StudentVUE grades.';
	}

	function toggleHypo() {
		hypoOn = !hypoOn;
		announcement = hypoOn
			? 'Hypothetical mode on. Your real grades are not changed.'
			: 'Hypothetical mode off. Showing your real grades.';
	}

	function addHypothetical(event: SubmitEvent) {
		event.preventDefault();
		const earned = parseNum(newEarned);
		const possible = parseNum(newPossible);
		if (earned === undefined || earned === null) {
			addError = 'Enter the points earned as a number, 0 or more.';
			return;
		}
		if (possible === undefined || possible === null || (possible === 0 && !newExtra)) {
			addError = 'Enter the points possible as a number above 0.';
			return;
		}
		if (data && data.categories.length > 0 && !newCategory) {
			addError = 'Choose a category.';
			return;
		}
		addError = null;
		const name = newName.trim() || 'Hypothetical assignment';
		additions = [
			...additions,
			{
				id: `hypothetical-${nextAddedId++}`,
				name,
				categoryId: newCategory || null,
				earned,
				possible,
				isExtraCredit: newExtra
			}
		];
		newName = '';
		newEarned = '';
		newPossible = '';
		newExtra = false;
		announceResult(`Added ${name}.`);
	}

	// ---- Tabs (arrow-key roving focus) ----

	function onTabKey(event: KeyboardEvent, index: number) {
		let next = index;
		if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
		else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = tabs.length - 1;
		else return;
		event.preventDefault();
		tab = tabs[next].id;
		document.getElementById(`tab-${tabs[next].id}`)?.focus();
	}

	function scoreText(r: Row): string {
		const sv = r.sv;
		const earned = r.calc.pointsEarned;
		const possible = r.calc.pointsPossible;
		if (r.calc.isMissing && !r.edited) return `0 / ${formatPoints(possible)}`;
		if (earned === null && sv?.score && !r.edited) return sv.score;
		return `${formatPoints(earned)} / ${formatPoints(possible)}`;
	}

	function rowPercent(r: Row): string | null {
		if (r.status !== 'counted' && r.status !== 'dropped') return null;
		const result = (hypo ?? real).assignments[r.id];
		if (!result || result.possible <= 0) return null;
		return formatPercent((result.earned / result.possible) * 100, 1);
	}

	const periodGroups = $derived.by(() => {
		const groups = new Map<string, NonNullable<typeof data>['periods']>();
		for (const p of data?.periods ?? []) {
			const key = p.group_name || '';
			groups.set(key, [...(groups.get(key) ?? []), p]);
		}
		return [...groups.entries()];
	});
</script>

<svelte:head>
	<title>{data ? `${data.class_name} — Raven` : gcCourse ? `${gcCourse.name} — Raven` : 'Class — Raven'}</title>
</svelte:head>

<p class="sr-only" role="status">{announcement}</p>

{#snippet tabList()}
	<div class="tablist" role="tablist" aria-label="Class sections">
		{#each tabs as t, i (t.id)}
			<button
				type="button"
				role="tab"
				id={`tab-${t.id}`}
				class="tab"
				aria-selected={tab === t.id}
				aria-controls={`panel-${t.id}`}
				tabindex={tab === t.id ? 0 : -1}
				onclick={() => (tab = t.id)}
				onkeydown={(e) => onTabKey(e, i)}
			>
				{t.label}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet classroomPanels()}
	<div role="tabpanel" id="panel-classwork" aria-labelledby="tab-classwork" hidden={tab !== 'classwork'} class="panel">
		{#if classworkSeen}
			{#if gcCourse}
				<ClassworkPanel {courseId} />
			{:else}
				<ClassroomUnlinked section="Classwork" classroomUrl={svCourseRow?.google_classroom_url} />
			{/if}
		{/if}
	</div>
	<div
		role="tabpanel"
		id="panel-announcements"
		aria-labelledby="tab-announcements"
		hidden={tab !== 'announcements'}
		class="panel"
	>
		{#if announcementsSeen}
			{#if gcCourse}
				<AnnouncementsPanel {courseId} />
			{:else}
				<ClassroomUnlinked section="Announcements" classroomUrl={svCourseRow?.google_classroom_url} />
			{/if}
		{/if}
	</div>
{/snippet}


{#if loading && !data && !gcCourse}
	<p class="type-body muted" role="status">Loading your class…</p>
{:else if notFound}
	<section class="card empty">
		<h1 class="type-headline">Class not found</h1>
		<p class="type-body muted">This class isn't in your account, or it has been removed.</p>
		<a href="/classes" class="btn btn-secondary">Back to classes</a>
	</section>
{:else if loadError}
	<section class="card stack">
		<h1 class="type-headline">Couldn't load this class</h1>
		<div class="alert-error" role="alert">{loadError}</div>
		<div class="actions">
			<button type="button" class="btn btn-primary" onclick={() => load(courseId, periodChoice)}>
				Try again
			</button>
			<a href="/classes" class="btn btn-secondary">Back to classes</a>
		</div>
	</section>
{:else if gcCourse}
	<nav aria-label="Breadcrumb" class="crumbs">
		<ol>
			<li><a href="/classes" class="link">Classes</a></li>
			<li aria-current="page">{gcCourse.name}</li>
		</ol>
	</nav>

	<div class="page-header" style:--accent={accentVar(gcCourse.name)}>
		<div class="title-block">
			<span class="accent-bar" aria-hidden="true"></span>
			<div>
				<h1 class="type-headline">{gcCourse.name}</h1>
				<p class="type-body page-sub">
					{[gcCourse.teacher, gcCourse.room ? `Room ${gcCourse.room}` : null].filter(Boolean).join(' · ') ||
						'Google Classroom'}
				</p>
			</div>
		</div>
	</div>

	{@render tabList()}
	{@render classroomPanels()}
{:else if data}
	<nav aria-label="Breadcrumb" class="crumbs">
		<ol>
			<li><a href="/classes" class="link">Classes</a></li>
			<li aria-current="page">{data.class_name}</li>
		</ol>
	</nav>

	<div class="page-header" style:--accent={accentVar(data.class_name)}>
		<div class="title-block">
			<span class="accent-bar" aria-hidden="true"></span>
			<div>
				<h1 class="type-headline">{data.class_name}</h1>
				<p class="type-body page-sub">
					{[data.teacher, data.room ? `Room ${data.room}` : null].filter(Boolean).join(' · ') ||
						'No teacher listed'}
				</p>
			</div>
		</div>
		{#if data.periods.length > 1}
			<div class="field period">
				<label class="field-label" for="period">Grading period</label>
				<select
					id="period"
					class="select"
					value={periodChoice ?? data.active_period_gu}
					disabled={loading}
					onchange={(e) => changePeriod(e.currentTarget.value)}
				>
					{#each periodGroups as [group, periods] (group)}
						{#if group && periodGroups.length > 1}
							<optgroup label={group}>
								{#each periods as p (p.period_gu)}
									<option value={p.period_gu}>{p.name}</option>
								{/each}
							</optgroup>
						{:else}
							{#each periods as p (p.period_gu)}
								<option value={p.period_gu}>{p.name}</option>
							{/each}
						{/if}
					{/each}
				</select>
			</div>
		{/if}
	</div>

	{@render tabList()}

	{@render classroomPanels()}

	<div role="tabpanel" id="panel-grades" aria-labelledby="tab-grades" hidden={tab !== 'grades'} class="panel stack">
		<!-- Overall readout -->
		<section class="card overall" aria-labelledby="overall-h">
			<div class="overall-main">
				<h2 id="overall-h" class="type-label muted">Current grade</h2>
				<div class="readout">
					{#if data.percent !== null || data.mark}
						<span class="grade tabular-nums">{formatPercent(data.percent)}</span>
						{#if data.mark}<span class="mark">{data.mark}</span>{/if}
					{:else}
						<span class="grade none">—</span>
						<span class="muted type-body-sm">No grade yet</span>
					{/if}
				</div>
				<div class="badges">
					{#if data.missing_count > 0}
						<span class="badge badge-error">{data.missing_count} missing</span>
					{/if}
					{#if data.upcoming_count > 0}
						<span class="badge">{data.upcoming_count} upcoming</span>
					{/if}
					<span class="badge">{data.is_weighting_on ? 'Weighted categories' : 'Total points'}</span>
				</div>
			</div>

			{#if hypoOn}
				<div class="overall-hypo" class:active={showHypo}>
					<h3 class="type-label muted">Hypothetical grade</h3>
					{#if showHypo && hypo}
						<div class="readout">
							<span class="grade tabular-nums">{formatPercent(hypo.percent)}</span>
							{#if hypo.letter}
								<span class="mark">{hypo.letter}</span>
							{/if}
							{#if delta !== null}
								<span class={['badge', delta < 0 ? 'badge-error' : 'badge-primary']}>
									{formatDelta(delta)} pts
								</span>
							{/if}
						</div>
						<p class="type-body-sm muted">
							Hypothetical estimate on the standard letter scale. Your real grade is
							{formatPercent(data.percent)}.
						</p>
					{:else}
						<p class="type-body muted">Change a score or add an assignment to see a what-if grade.</p>
					{/if}
				</div>
			{/if}
		</section>

		{#if canHypo}
			<div class="hypo-bar">
				<button
					type="button"
					class={['btn', hypoOn ? 'btn-primary' : 'btn-secondary']}
					aria-pressed={hypoOn}
					onclick={toggleHypo}
				>
					Hypothetical mode
				</button>
				{#if hypoOn}
					<button type="button" class="btn btn-ghost" disabled={!changed} onclick={() => resetHypothetical()}>
						Reset hypothetical
					</button>
				{/if}
				<p class="type-body-sm muted hypo-note">
					{#if hypoOn}
						Edits stay on this page and never change your real grades.
					{:else}
						Try out scores to see how they would change this grade.
					{/if}
				</p>
			</div>
		{/if}

		<!-- Categories -->
		{#if categoryRows.length > 0}
			<section class="card" aria-labelledby="cats-h">
				<h2 id="cats-h" class="type-title section-title">Categories</h2>
				<div class="table-wrap">
					<table class="cats">
						<thead>
							<tr>
								<th scope="col">Category</th>
								{#if data.is_weighting_on}<th scope="col" class="num">Weight</th>{/if}
								<th scope="col" class="num">Points</th>
								<th scope="col" class="num">Percent</th>
								{#if showHypo}<th scope="col" class="num">Hypothetical</th>{/if}
							</tr>
						</thead>
						<tbody>
							{#each categoryRows as c (c.id)}
								<tr>
									<th scope="row">
										{c.name}
										{#if c.dropScores > 0}
											<span class="drop muted">Drops lowest {c.dropScores}</span>
										{/if}
									</th>
									{#if data.is_weighting_on}
										<td class="num tabular-nums">{c.weight === null ? '—' : formatPercent(c.weight, 1)}</td>
									{/if}
									<td class="num tabular-nums">{formatPoints(c.earned)} / {formatPoints(c.possible)}</td>
									<td class="num">
										<span class="tabular-nums">{formatPercent(c.percent)}</span>
										{#if c.percent !== null}
											<span class="bar" aria-hidden="true">
												<span class="fill" style:width={`${Math.max(0, Math.min(100, c.percent))}%`}></span>
											</span>
										{/if}
									</td>
									{#if showHypo}
										<td class="num" class:changed={c.differs}>
											<span class="tabular-nums">{formatPercent(c.hypoPercent)}</span>
											<span class="sub tabular-nums muted">
												{formatPoints(c.hypoEarned)} / {formatPoints(c.hypoPossible)}
											</span>
										</td>
									{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}

		<!-- Add hypothetical assignment -->
		{#if hypoOn}
			<form class="card add-form" onsubmit={addHypothetical} aria-labelledby="add-h" novalidate>
				<h2 id="add-h" class="type-title">Add a hypothetical assignment</h2>
				<div class="add-grid">
					<div class="field">
						<label class="field-label" for="new-name">Name</label>
						<input id="new-name" class="input" type="text" placeholder="Final exam" bind:value={newName} />
					</div>
					{#if data.categories.length > 0}
						<div class="field">
							<label class="field-label" for="new-cat">Category</label>
							<select id="new-cat" class="select" bind:value={newCategory}>
								{#each data.categories as c (c.id)}
									<option value={c.id}>{c.name}</option>
								{/each}
							</select>
						</div>
					{/if}
					<div class="field">
						<label class="field-label" for="new-earned">Points earned</label>
						<input
							id="new-earned"
							class="input"
							type="number"
							inputmode="decimal"
							min="0"
							step="any"
							aria-invalid={addError ? 'true' : undefined}
							aria-describedby={addError ? 'add-error' : undefined}
							bind:value={newEarned}
						/>
					</div>
					<div class="field">
						<label class="field-label" for="new-possible">Points possible</label>
						<input
							id="new-possible"
							class="input"
							type="number"
							inputmode="decimal"
							min="0"
							step="any"
							aria-invalid={addError ? 'true' : undefined}
							aria-describedby={addError ? 'add-error' : undefined}
							bind:value={newPossible}
						/>
					</div>
				</div>
				<label class="check-row">
					<input type="checkbox" bind:checked={newExtra} />
					<span>Extra credit (adds to points earned only)</span>
				</label>
				{#if addError}
					<div id="add-error" class="alert-error" role="alert">{addError}</div>
				{/if}
				<div><button type="submit" class="btn btn-primary">Add assignment</button></div>
			</form>
		{/if}

		<!-- Assignments -->
		<section class="card" aria-labelledby="asg-h">
			<div class="asg-head">
				<h2 id="asg-h" class="type-title">Assignments</h2>
				<div class="segmented" role="group" aria-label="Filter assignments">
					{#each filters as f (f.value)}
						<button type="button" aria-pressed={filter === f.value} onclick={() => (filter = f.value)}>
							{f.label}
						</button>
					{/each}
				</div>
			</div>

			{#if rows.length === 0}
				<div class="empty">
					<p class="type-body muted">No assignments are posted for this grading period yet.</p>
				</div>
			{:else if visibleRows.length === 0}
				<p class="type-body muted">No {filter} assignments.</p>
			{:else}
				<ul class="asg-list">
					{#each visibleRows as r (r.id)}
						<li class="asg" class:is-added={r.added} class:is-edited={r.edited}>
							<div class="asg-main">
								<p class="asg-name">{r.name}</p>
								<p class="asg-meta type-body-sm muted">
									{[r.category, r.due ? `Due ${formatDate(r.due)}` : null].filter(Boolean).join(' · ') ||
										'No category'}
								</p>
								<div class="badges">
									{#if r.added}<span class="badge badge-primary">Hypothetical</span>{/if}
									{#if r.edited}<span class="badge badge-primary">Edited</span>{/if}
									{#if r.calc.isMissing}<span class="badge badge-error">Missing</span>{/if}
									{#if r.sv?.is_late}<span class="badge">Late{r.sv.penalty_pct ? ` −${formatPoints(r.sv.penalty_pct)}%` : ''}</span>{/if}
									{#if r.calc.isExcused}<span class="badge">Excused</span>{/if}
									{#if isDropped(r)}<span class="badge">Dropped</span>{/if}
									{#if r.calc.isExtraCredit}<span class="badge">Extra credit</span>{/if}
									{#if !r.calc.isForGrading}<span class="badge">Not for grading</span>{/if}
								</div>
								{#if r.sv?.notes}
									<p class="note type-body-sm"><span class="muted">Teacher note:</span> {r.sv.notes}</p>
								{/if}
							</div>

							{#if hypoOn}
								<div class="edit">
									<div class="pair">
										<div class="field">
											<label class="field-label" for={`e-${r.id}`}>Earned<span class="sr-only"> for {r.name}</span></label>
											<input
												id={`e-${r.id}`}
												class="input num-input"
												type="number"
												inputmode="decimal"
												min="0"
												step="any"
												value={r.calc.pointsEarned ?? ''}
												oninput={(e) => onEarned(r, e.currentTarget.value)}
												onchange={() => announceResult()}
											/>
										</div>
										<span class="slash" aria-hidden="true">/</span>
										<div class="field">
											<label class="field-label" for={`p-${r.id}`}>Possible<span class="sr-only"> for {r.name}</span></label>
											<input
												id={`p-${r.id}`}
												class="input num-input"
												type="number"
												inputmode="decimal"
												min="0"
												step="any"
												value={r.calc.pointsPossible ?? ''}
												oninput={(e) => onPossible(r, e.currentTarget.value)}
												onchange={() => announceResult()}
											/>
										</div>
									</div>
									<div class="toggles">
										{#if r.added}
											<button type="button" class="btn btn-danger btn-sm" onclick={() => deleteAdded(r)}>
												Delete<span class="sr-only"> {r.name}</span>
											</button>
										{:else}
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isExcused}
												onclick={() => toggleExcused(r)}
											>
												Excused<span class="sr-only">: {r.name}</span>
											</button>
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isMissing}
												onclick={() => toggleMissing(r)}
											>
												Missing<span class="sr-only">: {r.name}</span>
											</button>
										{/if}
									</div>
								</div>
							{:else}
								<div class="score">
									<span class="score-main tabular-nums">{scoreText(r)}</span>
									{#if rowPercent(r)}
										<span class="score-pct tabular-nums muted">{rowPercent(r)}</span>
									{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
{/if}

<style>
	.crumbs ol {
		list-style: none;
		margin: 0 0 var(--space-md);
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		font-size: 13px;
	}

	.crumbs li + li::before {
		content: '›';
		margin-right: var(--space-sm);
		color: var(--color-on-surface-variant);
	}

	.crumbs li[aria-current='page'] {
		color: var(--color-on-surface-variant);
	}

	.title-block {
		display: flex;
		gap: var(--space-md);
		min-width: 0;
	}

	.accent-bar {
		width: 4px;
		border-radius: var(--radius-full);
		background-color: var(--accent);
		flex-shrink: 0;
	}

	.period {
		min-width: 200px;
		max-width: 100%;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.tablist {
		display: flex;
		gap: var(--space-xs);
		border-bottom: 1px solid var(--color-outline-variant);
		margin-bottom: var(--space-lg);
		overflow-x: auto;
	}

	.tab {
		min-height: 44px;
		padding: 0 var(--space-md);
		border: none;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 500;
		cursor: pointer;
		white-space: nowrap;
	}

	.tab:hover {
		color: var(--color-on-surface);
	}

	.tab[aria-selected='true'] {
		color: var(--color-primary);
		border-bottom-color: var(--color-primary);
		font-weight: 600;
	}

	.panel[hidden] {
		display: none;
	}

	.overall {
		display: grid;
		gap: var(--space-lg);
	}

	.overall-hypo {
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.overall-hypo h3,
	.overall-main h2 {
		margin: 0 0 var(--space-xs);
	}

	.overall-hypo p {
		margin: var(--space-xs) 0 0;
	}

	@media (min-width: 768px) {
		.overall {
			grid-template-columns: 1fr 1fr;
		}

		.overall-hypo {
			padding-top: 0;
			border-top: none;
			padding-left: var(--space-lg);
			border-left: 1px solid var(--color-outline-variant);
		}
	}

	.readout {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-sm);
	}

	.grade {
		font-family: var(--font-display);
		font-size: 44px;
		font-weight: 700;
		line-height: 52px;
		letter-spacing: -0.5px;
	}

	.grade.none {
		color: var(--color-on-surface-variant);
	}

	.mark {
		font-family: var(--font-display);
		font-size: 22px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
		margin-top: var(--space-sm);
	}

	.hypo-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
	}

	.hypo-note {
		margin: 0;
		flex: 1 1 220px;
	}

	.section-title {
		margin-bottom: var(--space-md);
	}

	.table-wrap {
		overflow-x: auto;
	}

	.cats {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
	}

	.cats th,
	.cats td {
		padding: 10px 8px;
		text-align: left;
		vertical-align: top;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.cats thead th {
		font-size: 12px;
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.cats tbody th {
		font-weight: 600;
	}

	.cats tbody tr:last-child th,
	.cats tbody tr:last-child td {
		border-bottom: none;
	}

	.cats .num {
		text-align: right;
		white-space: nowrap;
	}

	.drop {
		display: block;
		font-size: 12px;
		font-weight: 400;
	}

	.sub {
		display: block;
		font-size: 12px;
	}

	.bar {
		display: block;
		height: 4px;
		margin-top: 6px;
		min-width: 72px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-high);
		overflow: hidden;
	}

	.fill {
		display: block;
		height: 100%;
		background-color: var(--color-primary);
	}

	td.changed {
		font-weight: 700;
		color: var(--color-primary);
	}

	.add-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.add-grid {
		display: grid;
		gap: var(--space-md);
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	}

	.asg-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		margin-bottom: var(--space-md);
	}

	.asg-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.asg {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.asg.is-added,
	.asg.is-edited {
		padding-inline: var(--space-sm);
		margin-inline: calc(var(--space-sm) * -1);
		background-color: var(--color-surface-container-low);
		border-left: 2px solid var(--color-primary);
	}

	.asg-main {
		min-width: 0;
	}

	.asg-name {
		margin: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.asg-meta {
		margin: 2px 0 0;
	}

	.note {
		margin: var(--space-sm) 0 0;
		padding: var(--space-sm) var(--space-md);
		border-left: 2px solid var(--color-outline-variant);
		overflow-wrap: anywhere;
	}

	.score {
		display: flex;
		align-items: baseline;
		gap: var(--space-sm);
	}

	.score-main {
		font-weight: 600;
		white-space: nowrap;
	}

	.score-pct {
		font-size: 13px;
	}

	.edit {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-sm) var(--space-md);
	}

	.pair {
		display: flex;
		align-items: flex-end;
		gap: var(--space-sm);
	}

	.slash {
		min-height: 44px;
		display: inline-flex;
		align-items: center;
		color: var(--color-on-surface-variant);
	}

	.num-input {
		width: 96px;
	}

	.toggles {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.chip {
		min-height: 44px;
		padding: 0 14px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline);
		background-color: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	.chip:hover {
		background-color: var(--color-surface-container);
	}

	.chip[aria-pressed='true'] {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	@media (min-width: 768px) {
		.asg {
			flex-direction: row;
			align-items: flex-start;
			justify-content: space-between;
			gap: var(--space-lg);
		}

		.chip {
			min-height: 36px;
		}

		.asg-main {
			flex: 1 1 auto;
		}

		.score {
			flex-direction: column;
			align-items: flex-end;
			gap: 0;
		}

		.edit {
			justify-content: flex-end;
			flex: 0 0 auto;
		}
	}
</style>
