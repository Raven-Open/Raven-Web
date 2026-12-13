<script lang="ts">
	/**
	 * Category breakdown and assignment table for the Grades tab (CHANGES.md #16, #27).
	 * Right-aligned tabular numbers, hairlines between rows only, a sticky header on desktop and
	 * two-line rows on phones. Any score can be edited in place; edited and added rows keep the
	 * real score visible and muted beside the hypothetical one.
	 */
	import { tick, type Snippet } from 'svelte';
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
		/** Paired Classroom items per StudentVUE assignment id. */
		classroomLinks: Map<string, AssignmentLinkDto[]>;
		/** Applies a hypothetical change to a real assignment or an added one. */
		onPatch: (id: string, patch: HypotheticalEdit) => void;
		/** Removes an edit or an added assignment (the page offers Undo). */
		onRemove: (id: string) => void;
		/** Adds a hypothetical assignment; returns its id. */
		onAdd: (a: Omit<HypotheticalAddition, 'id'>) => string;
		/** Called when an inline editor closes, so the page can announce the result. */
		onCommit: () => void;
		/** Rendered between the category breakdown and the assignments (what-if bar, solver). */
		between?: Snippet;
	}

	let { data, whatIf, edits, additions, filter, classroomLinks, onPatch, onRemove, onAdd, onCommit, between }: Props =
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

	// ---- Inline editor ----

	let openId = $state<string | null>(null);
	let earnedRaw = $state('');
	let possibleRaw = $state('');
	let editError = $state<string | null>(null);
	let snapshot: { earned: number | null; possible: number | null } | null = null;

	const openRow = $derived(openId ? (rows.find((r) => r.id === openId) ?? null) : null);

	$effect(() => {
		// The row went away (removed, reset, period change): close its editor.
		if (openId && !openRow) openId = null;
	});

	const domId = (kind: string, id: string) => `${uid}-${kind}-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

	async function openEditor(r: Row) {
		if (openId === r.id) return;
		if (openId) closeEditor(false);
		openId = r.id;
		snapshot = { earned: r.calc.pointsEarned, possible: r.calc.pointsPossible };
		earnedRaw = r.calc.pointsEarned === null ? '' : formatPoints(r.calc.pointsEarned);
		possibleRaw = r.calc.pointsPossible === null ? '' : formatPoints(r.calc.pointsPossible);
		editError = null;
		await tick();
		const input = document.getElementById(domId('earned', r.id)) as HTMLInputElement | null;
		input?.focus();
		input?.select();
	}

	function closeEditor(focusTrigger = true) {
		const id = openId;
		openId = null;
		editError = null;
		snapshot = null;
		onCommit();
		if (focusTrigger && id) void tick().then(() => document.getElementById(domId('edit', id))?.focus());
	}

	function cancelEditor() {
		if (openId && snapshot) onPatch(openId, { earned: snapshot.earned, possible: snapshot.possible });
		closeEditor();
	}

	function currentPossible(r: Row): number | null {
		const t = possibleRaw.trim();
		const n = Number(t);
		return t !== '' && Number.isFinite(n) && n >= 0 ? n : r.calc.pointsPossible;
	}

	function onEarnedInput(r: Row, raw: string) {
		earnedRaw = raw;
		const parsed = parseScoreInput(raw, currentPossible(r));
		if (parsed.kind === 'invalid') {
			editError = parsed.message;
			return;
		}
		editError = null;
		if (parsed.kind === 'empty') {
			onPatch(r.id, { earned: null });
			return;
		}
		const patch: HypotheticalEdit = { earned: parsed.earned };
		if (parsed.possible !== null) {
			patch.possible = parsed.possible;
			possibleRaw = formatPoints(parsed.possible);
		}
		onPatch(r.id, patch);
	}

	function onPossibleInput(r: Row, raw: string) {
		possibleRaw = raw;
		const t = raw.trim();
		if (t === '') {
			editError = null;
			onPatch(r.id, { possible: null });
			return;
		}
		const n = Number(t);
		if (!Number.isFinite(n) || n < 0) {
			editError = 'Enter points possible as a number, 0 or more.';
			return;
		}
		editError = null;
		onPatch(r.id, { possible: n });
	}

	function onEditorKey(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			cancelEditor();
		} else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
			event.preventDefault();
			closeEditor();
		}
	}

	function removeRow(r: Row) {
		const wasOpen = openId === r.id;
		openId = null;
		snapshot = null;
		onRemove(r.id);
		if (wasOpen) {
			void tick().then(() => {
				const trigger = document.getElementById(domId('edit', r.id));
				(trigger ?? document.getElementById(`${uid}-add`))?.focus();
			});
		}
	}

	function onScoreCellClick(r: Row, event: MouseEvent) {
		// A blurred grade's reveal button stops propagation; anything else in the cell opens the editor.
		if ((event.target as HTMLElement).closest('button, a, input')) return;
		void openEditor(r);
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
					{@const isOpen = openId === r.id}
					<tr class="asg-row" class:hypo class:open={isOpen}>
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
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
						<td class="num score-cell" onclick={(e) => onScoreCellClick(r, e)}>
							<span class="score-line">
								<span class="score-stack">
									<GradeValue
										value={score}
										ariaLabel={`Reveal ${hypo ? 'what-if score' : 'score'} for ${title}`}
										class={['score', hypo && 'score-hypo', r.calc.isMissing && 'score-missing', isDropped(r) && 'score-dropped']
											.filter(Boolean)
											.join(' ')}
									/>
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
								</span>
								<button
									type="button"
									id={domId('edit', r.id)}
									class="edit-btn"
									aria-expanded={isOpen}
									aria-controls={isOpen ? domId('editor', r.id) : undefined}
									aria-label={`Try a score for ${title}`}
									onclick={() => (isOpen ? closeEditor() : openEditor(r))}
								>
									<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
										<path d="M4 20h4L19 9l-4-4L4 16v4z" />
										<path d="M13.5 6.5l4 4" />
									</svg>
								</button>
							</span>
						</td>
						<td class="num col-pct tabular-nums">
							{#if pct}<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} />{/if}
						</td>
					</tr>
					{#if isOpen}
						<tr class="editor-row">
							<td colspan="3">
								<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
								<div
									id={domId('editor', r.id)}
									class="editor"
									role="group"
									aria-label={`What-if score for ${title}`}
									onkeydown={onEditorKey}
								>
									<div class="pair">
										<div class="field">
											<label class="field-label" for={domId('earned', r.id)}>Earned</label>
											<input
												id={domId('earned', r.id)}
												class="input num-input tabular-nums"
												type="text"
												inputmode="decimal"
												autocomplete="off"
												placeholder="18, 18/20 or 90%"
												value={earnedRaw}
												aria-invalid={editError ? 'true' : undefined}
												aria-describedby={editError ? domId('err', r.id) : undefined}
												oninput={(e) => onEarnedInput(r, e.currentTarget.value)}
											/>
										</div>
										<span class="slash" aria-hidden="true">/</span>
										<div class="field">
											<label class="field-label" for={domId('possible', r.id)}>Possible</label>
											<input
												id={domId('possible', r.id)}
												class="input num-input tabular-nums"
												type="text"
												inputmode="decimal"
												autocomplete="off"
												value={possibleRaw}
												aria-invalid={editError ? 'true' : undefined}
												aria-describedby={editError ? domId('err', r.id) : undefined}
												oninput={(e) => onPossibleInput(r, e.currentTarget.value)}
											/>
										</div>
									</div>
									{#if !r.added}
										<div class="toggles">
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isExcused}
												onclick={() => onPatch(r.id, { excused: !r.calc.isExcused })}
											>
												Excused
											</button>
											<button
												type="button"
												class="chip"
												aria-pressed={r.calc.isMissing}
												onclick={() => onPatch(r.id, { missing: !r.calc.isMissing })}
											>
												Missing
											</button>
										</div>
									{/if}
									<div class="editor-actions">
										{#if r.added}
											<button type="button" class="btn btn-ghost btn-sm" onclick={() => removeRow(r)}>Remove</button>
										{:else if r.edited}
											<button type="button" class="btn btn-ghost btn-sm" onclick={() => removeRow(r)}>Remove edit</button>
										{/if}
										<button type="button" class="btn btn-secondary btn-sm" onclick={() => closeEditor()}>Done</button>
									</div>
									{#if editError}
										<p id={domId('err', r.id)} class="field-error type-body-sm" role="alert">{editError}</p>
									{/if}
								</div>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	{/if}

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
							inputmode="decimal"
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

	.score-cell {
		cursor: pointer;
	}

	.score-line {
		display: inline-flex;
		align-items: flex-start;
		gap: var(--space-xs);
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

	.score-stack :global(.score-hypo) {
		color: var(--color-primary);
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

	.edit-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		margin: -12px -12px -12px 0;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.edit-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -4px;
	}

	.edit-btn[aria-expanded='true'] {
		color: var(--color-primary);
	}

	@media (hover: hover) and (pointer: fine) {
		.edit-btn {
			min-width: 32px;
			min-height: 32px;
			margin: -6px -8px -6px 0;
		}

		.edit-btn:hover {
			background-color: var(--color-surface-container);
			color: var(--color-on-surface);
		}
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

	.asg-row.open > * {
		background-color: var(--color-surface-container-low);
	}

	.editor-row td {
		border-top: none;
		padding-top: 0;
		background-color: var(--color-surface-container-low);
	}

	.editor {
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

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.slash {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--color-on-surface-variant);
	}

	.num-input {
		width: 8.5rem;
	}

	.toggles,
	.editor-actions,
	.add-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.editor-actions {
		margin-left: auto;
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

		.num-input {
			width: 7rem;
		}

		.input,
		.select {
			font-size: 16px;
		}

		.editor-actions {
			margin-left: 0;
			width: 100%;
		}
	}
</style>
