<script lang="ts">
	/**
	 * Category breakdown and assignment table for the Grades tab (CHANGES.md #16, #27).
	 * Right-aligned tabular numbers, hairlines between rows only, a sticky header on desktop and
	 * two-line rows on phones. With the page's single Hypothetical switch on, every score becomes an
	 * inline editor; edited and added rows keep the real score visible and muted beside it.
	 */
	import { tick, type Snippet } from 'svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import type { AssignmentLinkDto } from '$lib/api/matching';
	import type { CourseGradesResponse, SvAssignment } from '$lib/api/studentvue';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import {
		applyHypothetical,
		toCalcAssignment,
		type AssignmentStatus,
		type CalcAssignment,
		type HypotheticalAddition,
		type HypotheticalEdit,
		type WhatIfResult
	} from '$lib/grades/calcs';
	import { assignmentTitle, formatDate, formatPercent, formatPoints } from '$lib/format';
	import { dropRuleText, parseScoreInput, type GradeFilter } from './helpers';

	interface Props {
		data: CourseGradesResponse;
		whatIf: WhatIfResult;
		edits: Record<string, HypotheticalEdit>;
		additions: HypotheticalAddition[];
		filter: GradeFilter;
		/** The page's Hypothetical switch: scores are inline editors and rows can be added. */
		hypoOn: boolean;
		/** Paired Classroom items per StudentVUE assignment id. */
		classroomLinks: Map<string, AssignmentLinkDto[]>;
		/** Applies a hypothetical change to a real assignment or an added one. */
		onPatch: (id: string, patch: HypotheticalEdit) => void;
		/** Removes an edit or an added assignment (the page offers Undo). */
		onRemove: (id: string) => void;
		/** Adds a hypothetical assignment; returns its id. */
		onAdd: (a: Omit<HypotheticalAddition, 'id'>) => string;
		/** Called when an inline edit is committed, so the page can announce the result. */
		onCommit: () => void;
		/** Rendered between the category breakdown and the assignments (what-if bar, solver). */
		between?: Snippet;
	}

	let { data, whatIf, edits, additions, filter, hypoOn, classroomLinks, onPatch, onRemove, onAdd, onCommit, between }: Props =
		$props();

	const uid = $props.id();

	// ---- Rows ----

	const base = $derived<CalcAssignment[]>(data.assignments.map(toCalcAssignment));
	const baseById = $derived(new Map(base.map((a) => [a.id, a])));
	const svById = $derived(new Map<string, SvAssignment>(data.assignments.map((a) => [a.gradebook_id, a])));
	const changed = $derived(whatIf.changed);
	const live = $derived(changed ? whatIf.hypothetical : whatIf.real);
	const current = $derived(applyHypothetical(base, edits, additions));

	interface Row {
		id: string;
		name: string;
		category: string | null;
		due: string | null;
		sv: SvAssignment | null;
		/** With edits applied. */
		calc: CalcAssignment;
		/** The real assignment; null for an added one. */
		real: CalcAssignment | null;
		status: AssignmentStatus;
		added: boolean;
		edited: boolean;
	}

	const rows = $derived.by<Row[]>(() => {
		const addedIds = new Set(additions.map((a) => a.id));
		const categoryName = new Map(data.categories.map((c) => [c.id, c.name]));
		const list: Row[] = current.map((calc) => {
			const sv = svById.get(calc.id) ?? null;
			return {
				id: calc.id,
				name: calc.name,
				category: sv?.category ?? (calc.categoryId ? (categoryName.get(calc.categoryId) ?? null) : null),
				due: sv?.due_date ?? null,
				sv,
				calc,
				real: baseById.get(calc.id) ?? null,
				status: live.assignments[calc.id]?.status ?? 'ungraded',
				added: addedIds.has(calc.id),
				edited: edits[calc.id] !== undefined
			};
		});
		const added = list.filter((r) => r.added).reverse();
		const rest = list
			.filter((r) => !r.added)
			.sort((a, b) => {
				if (a.due && b.due) return b.due.localeCompare(a.due);
				if (a.due) return -1;
				if (b.due) return 1;
				return 0;
			});
		return [...added, ...rest];
	});

	function matchesFilter(r: Row, f: GradeFilter): boolean {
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
		return changed ? r.status === 'dropped' : (r.sv?.is_dropped ?? false);
	}

	/** The real score as StudentVUE shows it. */
	function realScore(r: Row): string {
		const a = r.real;
		if (!a) return '—';
		if (a.isMissing) return `0 / ${formatPoints(a.pointsPossible)}`;
		if (a.pointsEarned === null && r.sv?.score) return r.sv.score;
		if (a.pointsEarned === null) return `— / ${formatPoints(a.pointsPossible)}`;
		return `${formatPoints(a.pointsEarned)} / ${formatPoints(a.pointsPossible)}`;
	}

	/** What the score column shows: the hypothetical score for edited and added rows. */
	function shownScore(r: Row): string {
		if (!r.edited && !r.added) return realScore(r);
		const c = r.calc;
		if (c.isMissing && c.pointsEarned === null) return `0 / ${formatPoints(c.pointsPossible)}`;
		return `${formatPoints(c.pointsEarned)} / ${formatPoints(c.pointsPossible)}`;
	}

	function rowPercent(r: Row): string | null {
		if (r.status !== 'counted' && r.status !== 'dropped') return null;
		const result = live.assignments[r.id];
		if (!result || result.possible <= 0) return null;
		return formatPercent((result.earned / result.possible) * 100, 1);
	}

	// ---- Categories ----

	interface CategoryRow {
		id: string;
		name: string;
		weight: number | null;
		drop: string | null;
		percent: number | null;
		earned: number | null;
		possible: number | null;
		hypoPercent: number | null;
		differs: boolean;
	}

	const categoryRows = $derived.by<CategoryRow[]>(() => {
		const real = whatIf.real;
		const out: CategoryRow[] = [];
		for (const lc of live.categories) {
			const sv = data.categories.find((c) => c.id === lc.id);
			const rc = real.categories.find((c) => c.id === lc.id);
			if (!sv && lc.counted === 0 && lc.droppedIds.length === 0) continue;
			const differs =
				changed &&
				rc !== undefined &&
				((lc.percent === null) !== (rc.percent === null) ||
					(lc.percent !== null && rc.percent !== null && Math.abs(lc.percent - rc.percent) > 0.005));
			out.push({
				id: lc.id,
				name: lc.name,
				weight: sv ? sv.weight : null,
				drop: dropRuleText(lc.dropScores),
				percent: sv ? sv.percent : (rc?.percent ?? null),
				earned: sv ? sv.points_earned : (rc?.earned ?? null),
				possible: sv ? sv.points_possible : (rc?.possible ?? null),
				hypoPercent: lc.percent,
				differs
			});
		}
		return out;
	});

	// ---- Inline editing (Hypothetical on) ----

	/** Per-row note for a score that can't be read; the last good value stays applied. */
	let rowErrors = $state<Record<string, string>>({});

	const domId = (kind: string, id: string) => `${uid}-${kind}-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

	function setRowError(id: string, message: string | null) {
		if (message) rowErrors[id] = message;
		else delete rowErrors[id];
	}

	function inputValue(n: number | null): string {
		return n === null ? '' : formatPoints(n);
	}

	/** What the student is typing, per row, so a field never rewrites itself mid-keystroke. */
	let earnedDrafts = $state<Record<string, string>>({});
	let possibleDrafts = $state<Record<string, string>>({});
	/** The input currently focused (`earned:<id>`); it is shown clearly even with Blur grades on. */
	let focusedField = $state<string | null>(null);

	// Drafts never outlive the editors or the data they were typed against.
	$effect(() => {
		void data;
		if (!hypoOn) {
			earnedDrafts = {};
			possibleDrafts = {};
			focusedField = null;
		}
	});

	$effect(() => {
		void data;
		earnedDrafts = {};
		possibleDrafts = {};
	});

	function endDraft(id: string) {
		delete earnedDrafts[id];
		delete possibleDrafts[id];
		focusedField = null;
	}

	/** With Blur grades on, a real (unedited) score stays hidden until the student taps into it. */
	function earnedBlurred(r: Row): boolean {
		return privacyStore.blurGrades && !r.edited && !r.added && focusedField !== `earned:${r.id}`;
	}

	function onEarnedInput(r: Row, raw: string) {
		const parsed = parseScoreInput(raw, r.calc.pointsPossible);
		if (parsed.kind === 'invalid') {
			setRowError(r.id, parsed.message);
			return;
		}
		setRowError(r.id, null);
		if (parsed.kind === 'empty') {
			onPatch(r.id, { earned: null });
			return;
		}
		const patch: HypotheticalEdit = { earned: parsed.earned };
		if (parsed.possible !== null) patch.possible = parsed.possible;
		onPatch(r.id, patch);
	}

	function onPossibleInput(r: Row, raw: string) {
		const t = raw.trim();
		if (t === '') {
			setRowError(r.id, null);
			onPatch(r.id, { possible: null });
			return;
		}
		const n = Number(t);
		if (!Number.isFinite(n) || n < 0) {
			setRowError(r.id, 'Enter points possible as a number, 0 or more.');
			return;
		}
		setRowError(r.id, null);
		onPatch(r.id, { possible: n });
	}

	function removeRow(r: Row) {
		setRowError(r.id, null);
		onRemove(r.id);
		void tick().then(() => document.getElementById(`${uid}-add`)?.focus());
	}

	// ---- Add a hypothetical assignment ----

	let adding = $state(false);
	let newName = $state('');
	let newCategory = $state('');
	let newEarned = $state('');
	let newPossible = $state('');
	let newExtra = $state(false);
	let addError = $state<string | null>(null);

	$effect(() => {
		if (!data.categories.some((c) => c.id === newCategory)) newCategory = data.categories[0]?.id ?? '';
	});

	async function startAdding() {
		adding = true;
		addError = null;
		await tick();
		document.getElementById(`${uid}-new-name`)?.focus();
	}

	function stopAdding() {
		adding = false;
		addError = null;
		newName = '';
		newEarned = '';
		newPossible = '';
		newExtra = false;
		void tick().then(() => document.getElementById(`${uid}-add`)?.focus());
	}

	function submitAdd(event: SubmitEvent) {
		event.preventDefault();
		const possible = Number(newPossible.trim());
		if (newPossible.trim() === '' || !Number.isFinite(possible) || possible < 0 || (possible === 0 && !newExtra)) {
			addError = 'Enter the points possible as a number above 0.';
			return;
		}
		const parsed = parseScoreInput(newEarned, possible);
		if (parsed.kind !== 'score') {
			addError = parsed.kind === 'invalid' ? parsed.message : 'Enter the points earned.';
			return;
		}
		if (data.categories.length > 0 && !newCategory) {
			addError = 'Choose a category.';
			return;
		}
		onAdd({
			name: newName.trim() || 'Hypothetical assignment',
			categoryId: newCategory || null,
			earned: parsed.earned,
			possible: parsed.possible ?? possible,
			isExtraCredit: newExtra
		});
		stopAdding();
	}
</script>

{#if categoryRows.length > 0}
	<section class="surface" aria-labelledby={`${uid}-cats`}>
		<h2 id={`${uid}-cats`} class="section-title type-subtitle">Categories</h2>
		<div class="cats-wrap">
			<table class="grid cats">
				<thead>
					<tr>
						<th scope="col">Category</th>
						{#if data.is_weighting_on}<th scope="col" class="num wide">Weight</th>{/if}
						<th scope="col" class="num wide">Points</th>
						<th scope="col" class="num">Percent</th>
						{#if changed}<th scope="col" class="num">What-if</th>{/if}
					</tr>
				</thead>
				<tbody>
					{#each categoryRows as c (c.id)}
						{@const weight = data.is_weighting_on && c.weight !== null ? formatPercent(c.weight, 1) : null}
						{@const points = `${formatPoints(c.earned)} / ${formatPoints(c.possible)}`}
						<tr>
							<th scope="row">
								<span class="cat-name">{c.name}</span>
								<span class="sub muted narrow tabular-nums">
									{weight ? `${weight} of grade · ` : ''}<GradeValue value={points} ariaLabel={`Reveal ${c.name} points`} />
								</span>
								{#if c.drop}<span class="sub muted">{c.drop}</span>{/if}
							</th>
							{#if data.is_weighting_on}
								<td class="num wide tabular-nums">{weight ?? '—'}</td>
							{/if}
							<td class="num wide tabular-nums">
								<GradeValue value={points} ariaLabel={`Reveal ${c.name} points`} />
							</td>
							<td class="num tabular-nums">
								<GradeValue value={formatPercent(c.percent)} ariaLabel={`Reveal ${c.name} percent`} />
							</td>
							{#if changed}
								<td class="num tabular-nums" class:hypo-cell={c.differs}>
									<GradeValue
										value={formatPercent(c.hypoPercent)}
										ariaLabel={`Reveal ${c.name} what-if percent`}
									/>
								</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

{@render between?.()}

<section class="surface" aria-labelledby="asg-h">
	<header class="section-head">
		<h2 id="asg-h" class="section-title type-subtitle" tabindex="-1">Assignments</h2>
		{#if filter !== 'all'}
			<span class="type-label-md muted tabular-nums" role="status">{visibleRows.length} of {rows.length}</span>
		{/if}
	</header>

	{#if rows.length === 0 && !adding}
		<p class="empty type-body muted">No assignments this grading period yet.</p>
	{:else if visibleRows.length === 0 && !adding}
		<p class="empty type-body muted">No {filter} assignments.</p>
	{:else}
		<table class="grid asg">
			<thead>
				<tr>
					<th scope="col">Assignment</th>
					<th scope="col" class="num">Score</th>
					<th scope="col" class="num col-pct">Percent</th>
				</tr>
			</thead>
			<tbody>
				{#each visibleRows as r (r.id)}
					{@const title = assignmentTitle(r.name)}
					{@const score = shownScore(r)}
					{@const pct = rowPercent(r)}
					{@const hypo = r.edited || r.added}
					<tr class="asg-row" class:hypo>
						<th scope="row" class="name-cell">
							<span class="asg-name">{title}</span>
							{#if r.category || r.due}
								<span class="sub muted">
									{[r.category, r.due ? `Due ${formatDate(r.due)}` : null].filter(Boolean).join(' · ')}
								</span>
							{/if}
							{#if r.added || r.calc.isMissing || r.sv?.is_late || r.calc.isExcused || isDropped(r) || r.calc.isExtraCredit || !r.calc.isForGrading || (classroomLinks.get(r.id)?.length ?? 0) > 0}
								<span class="badges">
									{#if r.added}<span class="badge badge-primary">Hypothetical</span>{/if}
									{#if r.calc.isMissing}<span class="badge badge-error">Missing</span>{/if}
									{#if r.sv?.is_late}<span class="badge">Late{r.sv.penalty_pct ? ` −${formatPoints(r.sv.penalty_pct)}%` : ''}</span>{/if}
									{#if r.calc.isExcused}<span class="badge">Excused</span>{/if}
									{#if isDropped(r)}<span class="badge">Dropped</span>{/if}
									{#if r.calc.isExtraCredit}<span class="badge">Extra credit</span>{/if}
									{#if !r.calc.isForGrading}<span class="badge">Not for grading</span>{/if}
									{#each classroomLinks.get(r.id) ?? [] as link (`${link.gc_course_id}/${link.gc_coursework_id}`)}
										<a
											class="classroom-link"
											href={`/classes/${encodeURIComponent(link.gc_course_id)}/assignments/${encodeURIComponent(link.gc_coursework_id)}`}
										>
											<span class="badge">Classroom<span class="sr-only">: {title}</span></span>
										</a>
									{/each}
								</span>
							{/if}
							{#if r.sv?.notes}
								<span class="note type-body-sm"><span class="muted">Teacher note:</span> {r.sv.notes}</span>
							{/if}
						</th>
						<td class="num score-cell">
							{#if hypoOn}
								<div class="inline-edit" role="group" aria-label={`What-if score for ${title}`}>
									<div class="pair">
										<input
											id={domId('earned', r.id)}
											class="input num-input tabular-nums"
											type="text"
											inputmode="decimal"
											autocomplete="off"
											enterkeyhint="done"
											aria-label={`Earned for ${title}`}
											class:blurred={earnedBlurred(r)}
											value={earnedDrafts[r.id] ?? inputValue(r.calc.pointsEarned)}
											aria-invalid={rowErrors[r.id] ? 'true' : undefined}
											aria-describedby={rowErrors[r.id] ? domId('err', r.id) : undefined}
											onfocus={() => (focusedField = `earned:${r.id}`)}
											onblur={() => endDraft(r.id)}
											oninput={(e) => {
												earnedDrafts[r.id] = e.currentTarget.value;
												onEarnedInput(r, e.currentTarget.value);
											}}
											onchange={onCommit}
										/>
										<span class="slash" aria-hidden="true">/</span>
										<input
											id={domId('possible', r.id)}
											class="input num-input tabular-nums"
											type="text"
											inputmode="decimal"
											autocomplete="off"
											enterkeyhint="done"
											aria-label={`Possible for ${title}`}
											value={possibleDrafts[r.id] ?? inputValue(r.calc.pointsPossible)}
											aria-invalid={rowErrors[r.id] ? 'true' : undefined}
											aria-describedby={rowErrors[r.id] ? domId('err', r.id) : undefined}
											onblur={() => endDraft(r.id)}
											oninput={(e) => {
												possibleDrafts[r.id] = e.currentTarget.value;
												onPossibleInput(r, e.currentTarget.value);
											}}
											onchange={onCommit}
										/>
									</div>
									<div class="toggles">
										{#if !r.added}
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isExcused}
												onclick={() => onPatch(r.id, { excused: !r.calc.isExcused })}
											>
												Excused<span class="sr-only">: {title}</span>
											</button>
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isMissing}
												onclick={() => onPatch(r.id, { missing: !r.calc.isMissing })}
											>
												Missing<span class="sr-only">: {title}</span>
											</button>
										{/if}
										{#if r.added}
											<button type="button" class="chip" onclick={() => removeRow(r)}>
												Remove<span class="sr-only"> {title}</span>
											</button>
										{:else if r.edited}
											<button type="button" class="chip" onclick={() => removeRow(r)}>
												Undo edit<span class="sr-only"> for {title}</span>
											</button>
										{/if}
									</div>
									{#if r.edited}
										<span class="real-score muted">
											Real <GradeValue value={realScore(r)} ariaLabel={`Reveal real score for ${title}`} />
										</span>
									{/if}
									{#if pct}
										<span class="pct-inline muted">
											<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} />
										</span>
									{/if}
									{#if rowErrors[r.id]}
										<p id={domId('err', r.id)} class="field-error type-body-sm" role="alert">{rowErrors[r.id]}</p>
									{/if}
								</div>
							{:else}
								<span class="score-stack">
									<GradeValue
										value={score}
										ariaLabel={`Reveal score for ${title}`}
										class={['score', r.calc.isMissing && 'score-missing', isDropped(r) && 'score-dropped']
											.filter(Boolean)
											.join(' ')}
									/>
									{#if pct}
										<span class="pct-inline muted">
											<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} />
										</span>
									{/if}
								</span>
							{/if}
						</td>
						<td class="num col-pct tabular-nums">
							{#if pct}<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} />{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	{#if hypoOn}
	<div class="add">
		{#if adding}
			<form class="add-form" onsubmit={submitAdd} aria-labelledby={`${uid}-add-h`} novalidate>
				<h3 id={`${uid}-add-h`} class="sr-only">Add hypothetical assignment</h3>
				<div class="add-grid">
					<div class="field full">
						<label class="field-label" for={`${uid}-new-name`}>Name</label>
						<input id={`${uid}-new-name`} class="input" type="text" placeholder="Final exam" bind:value={newName} />
					</div>
					{#if data.categories.length > 0}
						<div class="field full">
							<label class="field-label" for={`${uid}-new-cat`}>Category</label>
							<select id={`${uid}-new-cat`} class="select" bind:value={newCategory}>
								{#each data.categories as c (c.id)}
									<option value={c.id}>{c.name}</option>
								{/each}
							</select>
						</div>
					{/if}
					<div class="field">
						<label class="field-label" for={`${uid}-new-earned`}>Earned</label>
						<input
							id={`${uid}-new-earned`}
							class="input tabular-nums"
							type="text"
							inputmode="text"
							autocomplete="off"
							aria-invalid={addError ? 'true' : undefined}
							aria-describedby={addError ? `${uid}-add-err` : undefined}
							bind:value={newEarned}
						/>
					</div>
					<div class="field">
						<label class="field-label" for={`${uid}-new-possible`}>Possible</label>
						<input
							id={`${uid}-new-possible`}
							class="input tabular-nums"
							type="text"
							inputmode="decimal"
							autocomplete="off"
							aria-invalid={addError ? 'true' : undefined}
							aria-describedby={addError ? `${uid}-add-err` : undefined}
							bind:value={newPossible}
						/>
					</div>
				</div>
				<label class="check-row">
					<input type="checkbox" bind:checked={newExtra} />
					<span>Extra credit</span>
				</label>
				{#if addError}
					<p id={`${uid}-add-err`} class="field-error type-body-sm" role="alert">{addError}</p>
				{/if}
				<div class="add-actions">
					<button type="submit" class="btn btn-primary btn-sm">Add assignment</button>
					<button type="button" class="btn btn-ghost btn-sm" onclick={stopAdding}>Cancel</button>
				</div>
			</form>
		{:else}
			<button type="button" id={`${uid}-add`} class="btn btn-ghost btn-sm add-btn" onclick={startAdding}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
					<path d="M12 5v14M5 12h14" />
				</svg>
				Add hypothetical assignment
			</button>
		{/if}
	</div>
	{/if}
</section>

<style>
	/* One flat hairlined surface per table; no overflow clipping so the header can stick. */
	.surface {
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-surface);
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.section-title,
	.section-head {
		margin: 0;
		padding: var(--space-compact) var(--space-md);
	}

	.section-head .section-title {
		padding: 0;
	}

	.empty {
		margin: 0;
		padding: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.cats-wrap {
		overflow-x: auto;
	}

	.grid {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		font-size: 14px;
	}

	.grid th,
	.grid td {
		padding: var(--space-compact) var(--space-md);
		text-align: left;
		vertical-align: top;
		border-top: 1px solid var(--color-outline-variant);
		font-weight: 400;
	}

	.grid thead th {
		padding-block: var(--space-sm);
		font-size: 12px;
		font-weight: 500;
		line-height: 1.2;
		color: var(--color-on-surface-variant);
		background-color: var(--color-surface-container-low);
	}

	.grid tbody th {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.grid .num {
		text-align: right;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	.sub {
		display: block;
		margin-top: 2px;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.4;
	}

	/* Phones fold the Weight and Points columns under the category name. */
	.cats .wide {
		display: none;
	}

	@media (min-width: 640px) {
		.cats .wide {
			display: table-cell;
		}

		.cats .narrow {
			display: none;
		}
	}

	.hypo-cell {
		color: var(--color-primary);
		font-weight: 600;
	}

	/* ---- Assignments ---- */

	/* Table rows treat height as a minimum: 48 px+ per row. */
	.asg-row {
		height: 48px;
	}

	.asg-row.hypo > th {
		box-shadow: inset 2px 0 0 var(--color-primary);
	}

	.asg-name {
		display: block;
		line-height: 1.4;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 6px;
		font-weight: 400;
	}

	.note {
		display: block;
		margin-top: var(--space-sm);
		padding-left: var(--space-sm);
		border-left: 2px solid var(--color-outline-variant);
		font-weight: 400;
		max-width: 65ch;
	}

	.classroom-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-block: -10px;
		text-decoration: none;
	}

	.classroom-link .badge {
		background-color: var(--color-secondary-container);
		border-color: transparent;
		color: var(--color-on-secondary-container);
	}

	.score-stack {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
	}

	.score-stack :global(.score) {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.score-stack :global(.score-missing) {
		color: var(--color-error);
	}

	.score-stack :global(.score-dropped) {
		color: var(--color-on-surface-variant);
		text-decoration: line-through;
	}

	.real-score,
	.pct-inline {
		font-size: 12px;
		line-height: 1.3;
	}

	/* Phones: two-line rows; the percent moves under the score. */
	.col-pct {
		display: none;
	}

	@media (min-width: 640px) {
		.col-pct {
			display: table-cell;
		}

		.pct-inline {
			display: none;
		}
	}

	/* Desktop: the header sticks under the top bar while the list scrolls. */
	@media (min-width: 1024px) {
		.asg thead th {
			position: sticky;
			top: var(--topbar-h, 48px);
			z-index: 1;
		}
	}

	.inline-edit {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-xs);
	}

	.pair {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
	}

	.slash {
		color: var(--color-on-surface-variant);
	}

	/* Compact, but never under a 44px touch target on phones; 16px so iOS doesn't zoom. */
	.num-input {
		width: 4.5rem;
		min-height: 44px;
		padding-inline: var(--space-sm);
		text-align: right;
		font-size: 16px;
	}

	/* Blur grades: the same neutral block GradeValue draws; the digits are not painted or selectable. */
	.num-input.blurred {
		color: transparent;
		background-color: var(--color-surface-container-high);
		user-select: none;
		-webkit-user-select: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.num-input {
			width: 5rem;
			min-height: 36px;
			font-size: 14px;
		}
	}

	.toggles {
		justify-content: flex-end;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.toggles,
	.add-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.field-error {
		flex-basis: 100%;
		margin: 0;
		color: var(--color-error);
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

	.chip[aria-pressed='true'] {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.chip:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.chip {
			min-height: 36px;
		}

		.chip:hover:not([aria-pressed='true']) {
			background-color: var(--color-surface-container);
		}
	}

	/* ---- Add ---- */

	.add {
		padding: var(--space-sm) var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.add-btn {
		gap: var(--space-xs);
		margin-left: calc(var(--space-compact) * -1);
	}

	.add-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding-block: var(--space-sm);
	}

	.add-grid {
		display: grid;
		gap: var(--space-md);
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.add-grid .full {
		grid-column: 1 / -1;
	}

	@media (min-width: 768px) {
		.add-grid {
			grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) repeat(2, minmax(0, 1fr));
		}

		.add-grid .full {
			grid-column: auto;
		}
	}

	@media (max-width: 639px) {
		.grid th,
		.grid td {
			padding-inline: var(--space-compact);
		}

		.input,
		.select {
			font-size: 16px;
		}
	}
</style>
