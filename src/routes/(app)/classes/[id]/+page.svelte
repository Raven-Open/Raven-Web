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

{#snippet tabList(accent: string)}
	<div class="tablist" role="tablist" aria-label="Class sections" style:--accent={accent}>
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
			<li><a href="/classes" class="crumb-link">Classes</a></li>
			<li aria-current="page">
				<span class="class-dot" style:background-color={accentVar(gcCourse.name)} aria-hidden="true"></span>
				{gcCourse.name}
			</li>
		</ol>
	</nav>

	<div class="class-head" style:--accent={accentVar(gcCourse.name)}>
		<div class="title-block">
			<div class="title-line">
				<span class="title-dot" aria-hidden="true"></span>
				<h1 class="type-headline">{gcCourse.name}</h1>
			</div>
			<p class="type-body-sm muted meta-line">
				{[gcCourse.teacher, gcCourse.room ? `Room ${gcCourse.room}` : null].filter(Boolean).join(' · ') ||
					'Google Classroom'}
			</p>
		</div>
	</div>

	{@render tabList(accentVar(gcCourse.name))}
	{@render classroomPanels()}
{:else if data}
	<nav aria-label="Breadcrumb" class="crumbs">
		<ol>
			<li><a href="/classes" class="crumb-link">Classes</a></li>
			<li aria-current="page">
				<span class="class-dot" style:background-color={accentVar(data.class_name)} aria-hidden="true"></span>
				{data.class_name}
			</li>
		</ol>
	</nav>

	<div class="class-head" style:--accent={accentVar(data.class_name)}>
		<div class="title-block">
			<div class="title-line">
				<span class="title-dot" aria-hidden="true"></span>
				<h1 class="type-headline">{data.class_name}</h1>
			</div>
			<p class="type-body-sm muted meta-line">
				{[data.teacher, data.room ? `Room ${data.room}` : null].filter(Boolean).join(' · ') ||
					'No teacher listed'}
			</p>
		</div>

		<div class="overall-inline">
			{#if showHypo && hypo}
				<span class="overall-label">Hypothetical</span>
				<span class="overall-val tabular-nums">
					{formatPercent(hypo.percent, 1)}{hypo.letter ? ` · ${hypo.letter}` : ''}
				</span>
				{#if delta !== null}
					<span class={['delta-pill tabular-nums', delta < 0 ? 'delta-neg' : 'delta-pos']}>
						{formatDelta(delta)}
					</span>
				{/if}
			{:else}
				<span class="overall-label">Overall</span>
				<span class="overall-val tabular-nums">
					{#if data.percent !== null}
						{formatPercent(data.percent, 1)}{data.mark ? ` · ${data.mark}` : ''}
					{:else if data.mark}
						{data.mark}
					{:else}
						—
					{/if}
				</span>
			{/if}
		</div>
	</div>

	{@render tabList(accentVar(data.class_name))}

	{@render classroomPanels()}

	<div role="tabpanel" id="panel-grades" aria-labelledby="tab-grades" hidden={tab !== 'grades'} class="panel stack">
		<!-- Compact Stitch toolbar: term, filter, and Hypothetical switch -->
		<div class="grades-toolbar">
			<div class="toolbar-left">
				{#if data.periods.length > 1}
					<select
						id="period"
						aria-label="Grading period"
						class="select period-select"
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
				{/if}

				<div class="segmented" role="group" aria-label="Filter assignments">
					{#each filters as f (f.value)}
						<button type="button" aria-pressed={filter === f.value} onclick={() => (filter = f.value)}>
							{f.label}
						</button>
					{/each}
				</div>
			</div>

			{#if canHypo}
				<div class="hypo-switch-wrap">
					{#if hypoOn && changed}
						<button type="button" class="btn btn-secondary btn-sm reset-btn" onclick={() => resetHypothetical()}>
							Reset
						</button>
					{/if}
					<button
						id="hypothetical-toggle"
						type="button"
						role="switch"
						aria-checked={hypoOn}
						aria-label="Hypothetical mode"
						class="switch"
						class:on={hypoOn}
						onclick={toggleHypo}
					>
						<span class="switch-knob" aria-hidden="true"></span>
					</button>
					<label for="hypothetical-toggle" class="switch-label">Hypothetical</label>
				</div>
			{/if}
		</div>

		{#if hypoOn}
			<p class="type-body-sm muted hypo-hint">
				What-if edits stay on this page and never change your real StudentVUE grade ({formatPercent(data.percent, 1)}).
			</p>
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
		<section class="card list-section" aria-labelledby="asg-h">
			<header class="list-section-head">
				<h2 id="asg-h" class="type-subtitle">Assignments</h2>
				<span class="type-label-md muted tabular-nums">
					{visibleRows.length} {visibleRows.length === 1 ? 'item' : 'items'}
				</span>
			</header>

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
	.crumbs {
		display: none;
	}

	@media (min-width: 768px) {
		.crumbs {
			display: block;
		}
	}

	.crumbs ol {
		list-style: none;
		margin: 0 0 var(--space-sm);
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		font-size: 13px;
	}

	.crumb-link {
		color: var(--color-on-surface-variant);
		text-decoration: none;
	}

	.crumb-link:hover {
		color: var(--color-on-surface);
	}

	.crumbs li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.crumbs li + li::before {
		content: '›';
		color: var(--color-on-surface-variant);
	}

	.crumbs li[aria-current='page'] {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.class-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		margin-bottom: var(--space-md);
	}

	.title-block {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.title-line {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.title-dot {
		width: 10px;
		height: 10px;
		border-radius: var(--radius-full);
		background-color: var(--accent);
		flex-shrink: 0;
	}

	.meta-line {
		margin: 0;
	}

	.overall-inline {
		display: flex;
		align-items: baseline;
		gap: 8px;
		flex-shrink: 0;
	}

	.overall-label {
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.overall-val {
		font-family: var(--font-display);
		font-size: 20px;
		font-weight: 700;
		line-height: 26px;
		letter-spacing: -0.2px;
	}

	@media (min-width: 768px) {
		.overall-val {
			font-size: 24px;
			line-height: 32px;
		}
	}

	.delta-pill {
		padding: 1px 7px;
		border-radius: var(--radius-full);
		font-size: 12px;
		font-weight: 600;
	}

	.delta-pos {
		background-color: color-mix(in srgb, var(--color-primary) 15%, transparent);
		color: var(--color-primary);
	}

	.delta-neg {
		background-color: var(--color-error-container);
		color: var(--color-on-error-container);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.tablist {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		border-bottom: 1px solid var(--color-outline-variant);
		margin-bottom: var(--space-md);
	}

	@media (min-width: 640px) {
		.tablist {
			display: flex;
			gap: var(--space-lg);
			margin-bottom: var(--space-lg);
		}
	}

	.tab {
		min-height: 40px;
		padding: 0 4px 8px;
		border: none;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
		text-align: center;
	}

	.tab:hover {
		color: var(--color-on-surface);
	}

	.tab[aria-selected='true'] {
		color: var(--color-on-surface);
		border-bottom-color: var(--accent, var(--color-primary));
	}

	.panel[hidden] {
		display: none;
	}

	.grades-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
	}

	.toolbar-left {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.period-select {
		width: auto;
		min-height: 36px;
		padding: 4px 28px 4px 10px;
		font-size: 13px;
	}

	.hypo-switch-wrap {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	.reset-btn {
		min-height: 30px;
		padding: 4px 10px;
		font-size: 12px;
	}

	.switch {
		position: relative;
		display: inline-flex;
		align-items: center;
		width: 36px;
		height: 20px;
		padding: 2px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-high);
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state);
	}

	.switch.on {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
	}

	.switch-knob {
		width: 14px;
		height: 14px;
		border-radius: var(--radius-full);
		background-color: var(--color-on-surface-variant);
		transform: translateX(0);
		transition:
			transform var(--duration-state) var(--ease-state),
			background-color var(--duration-state) var(--ease-state);
	}

	.switch.on .switch-knob {
		transform: translateX(16px);
		background-color: var(--color-on-primary);
	}

	.switch-label {
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface);
		cursor: pointer;
	}

	.hypo-hint {
		margin: -8px 0 0;
	}

	.list-section {
		padding: 0;
		overflow: hidden;
	}

	.list-section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	@media (min-width: 768px) {
		.list-section-head {
			padding: 14px 20px;
		}
	}

	.list-section .empty,
	.list-section > p {
		padding: 16px 20px;
		margin: 0;
	}

	.list-section .asg {
		padding: 12px 16px;
	}

	@media (min-width: 768px) {
		.list-section .asg {
			padding: 14px 20px;
		}
	}

	.list-section .asg:first-child {
		border-top: none;
	}

	.list-section .asg.is-added,
	.list-section .asg.is-edited {
		margin-inline: 0;
		padding-inline: 16px;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 6px;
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
