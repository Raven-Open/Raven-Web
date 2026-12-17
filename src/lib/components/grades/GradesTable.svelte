<script lang="ts">
	/**
	 * Category breakdown and assignment table for the Grades tab (CHANGES.md #16, #27).
	 * Right-aligned tabular numbers, hairlines between rows only, and
	 * two-line rows on phones. With the page's single Hypothetical switch on, every score becomes an
	 * inline editor; edited and added rows keep the real score visible and muted beside it.
	 */
	import { tick, type Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, slide } from 'svelte/transition';
	import Select from '$lib/components/Select.svelte';
	import NumberFlow from '@number-flow/svelte';
	import { fadeDuration, flipDuration, prefersReducedMotion } from '$lib/ui/motion';
	import { CELL_SPIN_TIMING, GRADE_OPACITY_TIMING, GRADE_TRANSFORM_TIMING } from '$lib/ui/numberFlow';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { itemTitleTransitionName } from '$lib/styles/classColors';
	import type { AssignmentLinkDto } from '$lib/api/matching';
	import type { CourseGradesResponse, GradeTestSignal, SvAssignment } from '$lib/api/studentvue';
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
	import { assignmentTitle, formatDate, formatDelta, formatPercent, formatPoints } from '$lib/format';
	import { readCategoriesCollapsed, writeCategoriesCollapsed } from './categoriesCollapse';
	import { dropRuleText, parseScoreInput, type GradeFilter } from './helpers';
	import { assignmentImpacts } from './trend';
	import { isEffectiveTest, toSchoolDateKey } from '$lib/components/today/weekAhead';

	interface Props {
		data: CourseGradesResponse;
		whatIf: WhatIfResult;
		edits: Record<string, HypotheticalEdit>;
		additions: HypotheticalAddition[];
		filter: GradeFilter;
		/** Course id used for `sv:<courseId>:<gradebook_id>` keys (test signals & ignore-in-Due). */
		courseId?: string;
		/** Case-insensitive search query matched against title, category and teacher notes. */
		searchQuery?: string;
		/** `'all'` or matching category id/name. */
		categoryFilter?: string;
		/** Per-assignment test signals keyed by `sv:<courseId>:<gradebook_id>`. */
		testSignals?: Record<string, GradeTestSignal>;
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
		/** Records a manual Assignment ↔ Test vote (`+1` = Test, `-1` = Assignment). */
		onVoteTest?: (itemId: string, vote: -1 | 1) => void;
		/** Clears active status/category/search filters from the empty state. */
		onClearFilters?: () => void;
		/** Rendered between the category breakdown and the assignments (what-if bar, solver). */
		between?: Snippet;
	}

	let {
		data,
		whatIf,
		edits,
		additions,
		filter,
		courseId = '',
		searchQuery = '',
		categoryFilter = 'all',
		testSignals = {},
		hypoOn,
		classroomLinks,
		onPatch,
		onRemove,
		onAdd,
		onCommit,
		onVoteTest,
		onClearFilters,
		between
	}: Props = $props();

	const uid = $props.id();

	// ---- Rows ----

	const base = $derived<CalcAssignment[]>(data.assignments.map(toCalcAssignment));
	const baseById = $derived(new Map(base.map((a) => [a.id, a])));
	const svById = $derived(new Map<string, SvAssignment>(data.assignments.map((a) => [a.gradebook_id, a])));
	const changed = $derived(whatIf.changed);
	const live = $derived(changed ? whatIf.hypothetical : whatIf.real);
	const current = $derived(applyHypothetical(base, edits, additions));

	/** Per-assignment change to the class grade, with hypothetical edits applied. */
	const impacts = $derived(
		assignmentImpacts(
			data.categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight, dropScores: c.drop_scores })),
			current,
			{
				isWeightingOn: data.is_weighting_on,
				roundingOn: data.percentage_rounding_on,
				roundingPlaces: data.percentage_rounding_places
			}
		)
	);

	/** Badge rows that appear after the row (Classroom links arrive later) grow in instead of jumping. */
	function growIn(node: Element) {
		const s = slide(node, { duration: flipDuration(200), easing: cubicOut });
		return { ...s, css: (t: number, u: number) => `${s.css?.(t, u) ?? ''};opacity:${t};` };
	}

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

	const UNCATEGORIZED_FILTER = '__uncategorized__';
	const declaredCategoryIds = $derived(new Set(data.categories.map((c) => c.id)));

	function matchesCategory(r: Row, cat: string): boolean {
		if (!cat || cat === 'all') return true;
		if (cat === UNCATEGORIZED_FILTER) {
			const id = r.sv?.category_id || r.calc.categoryId;
			return !id || !declaredCategoryIds.has(id);
		}
		return r.sv?.category_id === cat || r.category === cat || r.calc.categoryId === cat;
	}

	function matchesSearch(r: Row, query: string): boolean {
		const q = query.trim().toLowerCase();
		if (!q) return true;
		return (
			r.name.toLowerCase().includes(q) ||
			(r.category ?? '').toLowerCase().includes(q) ||
			(r.sv?.notes ?? '').toLowerCase().includes(q)
		);
	}

	const hasActiveFilters = $derived(
		filter !== 'all' || (categoryFilter !== '' && categoryFilter !== 'all') || searchQuery.trim().length > 0
	);

	const visibleRows = $derived(
		rows.filter((r) => matchesFilter(r, filter) && matchesCategory(r, categoryFilter) && matchesSearch(r, searchQuery))
	);

	// ---- Categories collapse (per-device memory) ----

	let categoriesCollapsed = $state(readCategoriesCollapsed());

	function toggleCategories() {
		categoriesCollapsed = !categoriesCollapsed;
		writeCategoriesCollapsed(categoriesCollapsed);
	}

	// ---- Expandable SV assignment details & test switcher ----

	let expandedId = $state<string | null>(null);

	function svItemId(sv: SvAssignment): string {
		return `sv:${courseId}:${sv.gradebook_id}`;
	}

	function toggleExpanded(id: string) {
		expandedId = expandedId === id ? null : id;
	}

	function onRowClick(event: MouseEvent, r: Row) {
		if (!r.sv) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('input, button, a, label, select, textarea, .inline-edit')) return;
		toggleExpanded(r.id);
	}

	function isTestForRow(r: Row): { isTest: boolean; signal: GradeTestSignal | undefined } {
		if (!r.sv) return { isTest: false, signal: undefined };
		const itemId = svItemId(r.sv);
		const signal = testSignals[itemId];
		const isTest = isEffectiveTest({ id: itemId, title: r.sv.name, category_name: r.sv.category }, testSignals);
		return { isTest, signal };
	}

	function canIgnoreInDue(r: Row): boolean {
		if (!courseId || !r.sv || r.calc.isMissing || r.status !== 'ungraded' || !r.sv.due_date) return false;
		const linkedItems = classroomLinks.get(r.id) ?? [];
		if (linkedItems.length > 0 || Boolean(r.sv.google_assignment_url)) return false;
		const dueKey = toSchoolDateKey(r.sv.due_date);
		const todayKey = toSchoolDateKey(new Date().toISOString());
		return Boolean(dueKey && todayKey && dueKey < todayKey);
	}

	function handleIgnoreInDue(itemId: string) {
		ignoredDueStore.ignore(itemId);
		uiStore.showToast({
			message: 'Ignored in Due.',
			undoLabel: 'Undo',
			onUndo: () => ignoredDueStore.restore(itemId)
		});
	}

	function handleUnignoreInDue(itemId: string) {
		ignoredDueStore.restore(itemId);
		uiStore.showToast({ message: 'Restored to Due.' });
	}

	function testHintText(signal: GradeTestSignal | undefined): string | null {
		if (!signal) return null;
		if (signal.user_vote !== null && signal.user_vote !== undefined) return 'Marked by you';
		if (signal.category_match) return 'In Tests category';
		return null;
	}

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

	function rowPercentValue(r: Row): number | null {
		if (r.status !== 'counted' && r.status !== 'dropped') return null;
		const result = live.assignments[r.id];
		if (!result || result.possible <= 0) return null;
		return (result.earned / result.possible) * 100;
	}

	function rowPercent(r: Row): string | null {
		const val = rowPercentValue(r);
		return val === null ? null : formatPercent(val, 1);
	}

	// ---- Layout transition when toggling Hypothetical mode (rows widen & grow) ----

	let asgSurfaceEl = $state<HTMLElement | null>(null);
	let lastHypoOn: boolean | null = null;
	let hypoFlipSnap: {
		surfaceHeight: number;
		rows: Map<string, { top: number; scoreLeft: number; scoreWidth: number; nameWidth: number }>;
	} | null = null;

	$effect.pre(() => {
		const next = hypoOn;
		if (lastHypoOn === null) {
			lastHypoOn = next;
			return;
		}
		if (lastHypoOn === next) return;
		lastHypoOn = next;
		if (!asgSurfaceEl || prefersReducedMotion()) {
			hypoFlipSnap = null;
			return;
		}
		const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
		const rowsMap = new Map<string, { top: number; scoreLeft: number; scoreWidth: number; nameWidth: number }>();
		for (const row of asgSurfaceEl.querySelectorAll<HTMLTableRowElement>('tr.asg-row[id]')) {
			const rect = row.getBoundingClientRect();
			if (rect.bottom < -300 || rect.top > vh + 400) continue;
			const scoreEl = row.querySelector<HTMLElement>('td.score-cell');
			const nameEl = row.querySelector<HTMLElement>('th.name-cell');
			const scoreRect = scoreEl?.getBoundingClientRect();
			const nameRect = nameEl?.getBoundingClientRect();
			rowsMap.set(row.id, {
				top: rect.top,
				scoreLeft: scoreRect?.left ?? rect.right,
				scoreWidth: scoreRect?.width ?? 0,
				nameWidth: nameRect?.width ?? 0
			});
		}
		hypoFlipSnap = {
			surfaceHeight: asgSurfaceEl.getBoundingClientRect().height,
			rows: rowsMap
		};
	});

	$effect(() => {
		// Track `hypoOn` so this runs immediately after Svelte updates the DOM for the toggle.
		const isHypo = hypoOn;
		const snap = hypoFlipSnap;
		if (!snap || !asgSurfaceEl) return;
		hypoFlipSnap = null;

		const surface = asgSurfaceEl;
		const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
		const newHeight = surface.getBoundingClientRect().height;
		if (Math.abs(newHeight - snap.surfaceHeight) > 1 && typeof surface.animate === 'function') {
			surface.style.overflow = 'hidden';
			const anim = surface.animate(
				[{ height: `${snap.surfaceHeight}px` }, { height: `${newHeight}px` }],
				{ duration: 340, easing }
			);
			anim.onfinish = () => {
				surface.style.overflow = '';
			};
			anim.oncancel = () => {
				surface.style.overflow = '';
			};
		}

		for (const [id, prev] of snap.rows) {
			const row = document.getElementById(id);
			if (!row || typeof row.animate !== 'function') continue;
			const rect = row.getBoundingClientRect();
			const dy = prev.top - rect.top;
			if (Math.abs(dy) > 1) {
				row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], {
					duration: 360,
					easing
				});
			}

			const scoreEl = row.querySelector<HTMLElement>('td.score-cell');
			const scoreContent = scoreEl?.firstElementChild as HTMLElement | null;
			if (scoreEl && scoreContent && typeof scoreContent.animate === 'function') {
				const newScoreRect = scoreEl.getBoundingClientRect();
				const rawDx = prev.scoreLeft - newScoreRect.left;
				const dx = Math.max(-28, Math.min(28, rawDx || (isHypo ? 14 : -14)));
				scoreContent.animate(
					[
						{ opacity: 0.25, transform: `translateX(${dx}px) scale(0.96)` },
						{ opacity: 1, transform: 'translateX(0) scale(1)' }
					],
					{ duration: 340, easing }
				);
			}

			const nameEl = row.querySelector<HTMLElement>('th.name-cell');
			if (nameEl && prev.nameWidth > 0 && typeof nameEl.animate === 'function') {
				const newNameWidth = nameEl.getBoundingClientRect().width;
				const widthDelta = prev.nameWidth - newNameWidth;
				if (Math.abs(widthDelta) > 4) {
					nameEl.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
				}
			}
		}
	});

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
		const wasAdded = r.added;
		void tick().then(() => {
			// Never jump the viewport or open the soft keyboard on mobile when undoing an edit.
			const target = wasAdded ? document.getElementById('asg-h') : document.getElementById(domId('row', r.id));
			target?.focus({ preventScroll: true });
		});
	}

	// ---- Add a hypothetical assignment ----

	let adding = $state<false | 'top' | 'bottom'>(false);
	let newName = $state('');
	let newCategory = $state('');
	let newEarned = $state('');
	let newPossible = $state('');
	let newExtra = $state(false);
	let addError = $state<string | null>(null);

	$effect(() => {
		if (!data.categories.some((c) => c.id === newCategory)) newCategory = data.categories[0]?.id ?? '';
	});

	$effect(() => {
		if (!hypoOn && adding) adding = false;
	});

	async function startAdding(where: 'top' | 'bottom' = 'bottom') {
		adding = where;
		addError = null;
		await tick();
		document.getElementById(`${uid}-new-name`)?.focus();
	}

	function stopAdding() {
		const from = adding;
		adding = false;
		addError = null;
		newName = '';
		newEarned = '';
		newPossible = '';
		newExtra = false;
		void tick().then(() => document.getElementById(from === 'top' ? `${uid}-add-top` : `${uid}-add`)?.focus());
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

<!-- How much this assignment moved the class grade from the one before it; follows hypothetical edits. -->
{#snippet impactValue(impact: number | null, title: string)}
	{#if impact !== null && Math.abs(impact) >= 0.005}
		<span class="impact tabular-nums" class:up={impact > 0} class:down={impact < 0}>
			<GradeValue value={`${formatDelta(impact, 2)}%`} ariaLabel={`Reveal grade change for ${title}`}>
				{#if hypoOn}
					<NumberFlow
						value={impact / 100}
						format={{ style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 }}
						spinTiming={CELL_SPIN_TIMING}
						transformTiming={GRADE_TRANSFORM_TIMING}
						opacityTiming={GRADE_OPACITY_TIMING}
					/>
				{:else}
					{formatDelta(impact, 2)}%
				{/if}
			</GradeValue>
			<span class="sr-only"> change to class grade</span>
		</span>
	{/if}
{/snippet}

{#if data.is_weighting_on && categoryRows.length > 0}
	<section class="surface" aria-labelledby={`${uid}-cats`}>
		<button
			type="button"
			class="cat-toggle"
			aria-expanded={!categoriesCollapsed}
			aria-controls={`${uid}-cats-panel`}
			onclick={toggleCategories}
		>
			<span class="cat-toggle-label">
				<span id={`${uid}-cats`} class="section-title type-subtitle">Categories</span>
				{#if categoriesCollapsed}
					<span class="type-label-md muted tabular-nums">
						{categoryRows.length} {categoryRows.length === 1 ? 'category' : 'categories'}
					</span>
				{/if}
			</span>
			<svg
				class="chevron"
				class:rotated={!categoriesCollapsed}
				viewBox="0 0 24 24"
				width="18"
				height="18"
				fill="none"
				stroke="currentColor"
				stroke-width="1.75"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="m6 9 6 6 6-6" />
			</svg>
		</button>
		<div
			id={`${uid}-cats-panel`}
			class="collapse-panel"
			class:collapsed={categoriesCollapsed}
			inert={categoriesCollapsed}
		>
			<div class="collapse-inner">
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
										<GradeValue value={formatPercent(c.percent)} ariaLabel={`Reveal ${c.name} percent`}>
											{#if c.percent !== null && Number.isFinite(c.percent)}
												<NumberFlow
													value={c.percent / 100}
													format={{ style: 'percent', maximumFractionDigits: 2 }}
													spinTiming={CELL_SPIN_TIMING}
													transformTiming={GRADE_TRANSFORM_TIMING}
													opacityTiming={GRADE_OPACITY_TIMING}
												/>
											{:else}
												{formatPercent(c.percent)}
											{/if}
										</GradeValue>
									</td>
									{#if changed}
										<td class="num tabular-nums" class:hypo-cell={c.differs}>
											<GradeValue
												value={formatPercent(c.hypoPercent)}
												ariaLabel={`Reveal ${c.name} what-if percent`}
											>
												{#if c.hypoPercent !== null && Number.isFinite(c.hypoPercent)}
													<NumberFlow
														value={c.hypoPercent / 100}
														format={{ style: 'percent', maximumFractionDigits: 2 }}
														spinTiming={CELL_SPIN_TIMING}
														transformTiming={GRADE_TRANSFORM_TIMING}
														opacityTiming={GRADE_OPACITY_TIMING}
													/>
												{:else}
													{formatPercent(c.hypoPercent)}
												{/if}
											</GradeValue>
										</td>
									{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</section>
{/if}

{@render between?.()}

<section bind:this={asgSurfaceEl} class="surface" aria-labelledby="asg-h">
	<header class="section-head">
		<h2 id="asg-h" class="section-title type-subtitle" tabindex="-1">Assignments</h2>
		{#if hasActiveFilters || hypoOn}
			<div class="section-head-actions">
				{#if hasActiveFilters}
					<span class="type-label-md muted tabular-nums" role="status">{visibleRows.length} of {rows.length}</span>
				{/if}
				{#if hypoOn}
					<button
						type="button"
						id={`${uid}-add-top`}
						class="btn btn-ghost btn-sm head-add-btn"
						aria-label="Add hypothetical assignment"
						aria-expanded={adding === 'top'}
						onclick={() => (adding === 'top' ? stopAdding() : startAdding('top'))}
					>
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
							<path d="M12 5v14M5 12h14" />
						</svg>
					</button>
				{/if}
			</div>
		{/if}
	</header>

	{#snippet addForm()}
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
						<Select
							id={`${uid}-new-cat`}
							bind:value={newCategory}
							options={data.categories.map((c) => ({ value: c.id, label: c.name }))}
						/>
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
	{/snippet}

	{#if hypoOn && adding === 'top'}
		<div class="add" transition:slide={{ duration: flipDuration(260), easing: cubicOut }}>
			{@render addForm()}
		</div>
	{/if}

	{#if rows.length === 0 && !adding}
		<p class="empty type-body muted">No assignments this grading period yet.</p>
	{:else if visibleRows.length === 0 && !adding}
		<div class="empty empty-filtered">
			<p class="type-body muted empty-msg">No assignments match those filters.</p>
			{#if onClearFilters}
				<button type="button" class="btn btn-ghost btn-sm" onclick={onClearFilters}>Clear filters</button>
			{/if}
		</div>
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
					{@const pctVal = rowPercentValue(r)}
					{@const pct = pctVal === null ? null : formatPercent(pctVal, 1)}
					{@const hypo = r.edited || r.added}
					{@const expandable = r.sv !== null}
					{@const isExpanded = expandable && expandedId === r.id}
					{@const linkedItems = classroomLinks.get(r.id) ?? []}
					{@const impact = impacts.get(r.id) ?? null}
					{@const tName = r.sv ? itemTitleTransitionName('sv', r.sv.gradebook_id) : null}
					<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
					<tr
						id={domId('row', r.id)}
						tabindex="-1"
						class="asg-row"
						class:hypo
						class:expandable
						class:expanded={isExpanded}
						in:fade={{ duration: fadeDuration(150) }}
						onclick={(e) => onRowClick(e, r)}
					>
						<th scope="row" class="name-cell">
							<div class="name-head">
								<span
									class="asg-name"
									style:view-transition-name={tName && uiStore.activeTitleTransition === tName ? tName : undefined}
								>{title}</span>
								{#if expandable}
									<button
										type="button"
										class="expand-btn"
										aria-expanded={isExpanded}
										aria-controls={domId('detail', r.id)}
										aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${title}`}
										onclick={() => toggleExpanded(r.id)}
									>
										<svg
											class="chevron chevron-sm"
											class:rotated={isExpanded}
											viewBox="0 0 24 24"
											width="16"
											height="16"
											fill="none"
											stroke="currentColor"
											stroke-width="1.75"
											stroke-linecap="round"
											stroke-linejoin="round"
											aria-hidden="true"
										>
											<path d="m6 9 6 6 6-6" />
										</svg>
									</button>
								{/if}
							</div>
							{#if r.category || r.due}
								<span class="sub muted">
									{[r.category, r.due ? `Due ${formatDate(r.due)}` : null].filter(Boolean).join(' · ')}
								</span>
							{/if}
							{#if r.added || r.calc.isMissing || r.sv?.is_late || r.calc.isExcused || isDropped(r) || r.calc.isExtraCredit || !r.calc.isForGrading || linkedItems.length > 0}
								<span class="badges" in:growIn>
									{#if r.added}<span class="badge badge-primary">Hypothetical</span>{/if}
									{#if r.calc.isMissing}<span class="badge badge-error">Missing</span>{/if}
									{#if r.sv?.is_late}<span class="badge">Late{r.sv.penalty_pct ? ` −${formatPoints(r.sv.penalty_pct)}%` : ''}</span>{/if}
									{#if r.calc.isExcused}<span class="badge">Excused</span>{/if}
									{#if isDropped(r)}<span class="badge">Dropped</span>{/if}
									{#if r.calc.isExtraCredit}<span class="badge">Extra credit</span>{/if}
									{#if !r.calc.isForGrading}<span class="badge">Not for grading</span>{/if}
									{#each linkedItems as link (`${link.gc_course_id}/${link.gc_coursework_id}`)}
										<a
											in:fade={{ duration: fadeDuration(160) }}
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
									{@render impactValue(impact, title)}
									{#if r.edited}
										<span class="real-score muted">
											Real <GradeValue value={realScore(r)} ariaLabel={`Reveal real score for ${title}`} />
										</span>
									{/if}
									{#if pct}
										<span class="pct-inline muted">
											<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`}>
												{#if pctVal !== null}
													<NumberFlow
														value={pctVal / 100}
														format={{ style: 'percent', maximumFractionDigits: 1 }}
														spinTiming={CELL_SPIN_TIMING}
														transformTiming={GRADE_TRANSFORM_TIMING}
														opacityTiming={GRADE_OPACITY_TIMING}
													/>
												{:else}
													{pct}
												{/if}
											</GradeValue>
										</span>
									{/if}
									{#if rowErrors[r.id]}
										<p id={domId('err', r.id)} class="field-error type-body-sm" role="alert">{rowErrors[r.id]}</p>
									{/if}
								</div>
							{:else}
								<span class="score-stack">
									<span class="score-line">
										{@render impactValue(impact, title)}
										<GradeValue
											value={score}
											ariaLabel={`Reveal score for ${title}`}
											class={['score', r.calc.isMissing && 'score-missing', isDropped(r) && 'score-dropped']
												.filter(Boolean)
												.join(' ')}
										/>
									</span>
									{#if pct}
										<span class="pct-inline muted">
											<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`}>
												{#if pctVal !== null}
													<NumberFlow
														value={pctVal / 100}
														format={{ style: 'percent', maximumFractionDigits: 1 }}
														spinTiming={CELL_SPIN_TIMING}
														transformTiming={GRADE_TRANSFORM_TIMING}
														opacityTiming={GRADE_OPACITY_TIMING}
													/>
												{:else}
													{pct}
												{/if}
											</GradeValue>
										</span>
									{/if}
								</span>
							{/if}
						</td>
						<td class="num col-pct tabular-nums">
							{#if pct}
								<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`}>
									{#if hypoOn && pctVal !== null}
										<NumberFlow
											value={pctVal / 100}
											format={{ style: 'percent', maximumFractionDigits: 1 }}
											spinTiming={CELL_SPIN_TIMING}
											transformTiming={GRADE_TRANSFORM_TIMING}
											opacityTiming={GRADE_OPACITY_TIMING}
										/>
									{:else}
										{pct}
									{/if}
								</GradeValue>
							{/if}
						</td>
					</tr>
					{#if isExpanded && r.sv}
						{@const sv = r.sv}
						{@const itemId = svItemId(sv)}
						{@const testInfo = isTestForRow(r)}
						{@const hint = testHintText(testInfo.signal)}
						{@const ignored = courseId !== '' && ignoredDueStore.isIgnored(itemId)}
						{@const showIgnore = !ignored && canIgnoreInDue(r)}
						<tr class="detail-row">
							<td colspan="3" class="detail-cell">
								<div id={domId('detail', r.id)} class="detail-animate">
									<div class="detail-inner">
										<dl class="detail-grid">
											{#if r.category}
												<div class="detail-item">
													<dt class="detail-term muted">Category</dt>
													<dd class="detail-val">{r.category}</dd>
												</div>
											{/if}
											{#if sv.assigned_date}
												<div class="detail-item">
													<dt class="detail-term muted">Assigned</dt>
													<dd class="detail-val tabular-nums">{formatDate(sv.assigned_date)}</dd>
												</div>
											{/if}
											{#if sv.due_date}
												<div class="detail-item">
													<dt class="detail-term muted">Due</dt>
													<dd class="detail-val tabular-nums">{formatDate(sv.due_date)}</dd>
												</div>
											{/if}
											{#if sv.weight !== null && sv.weight !== 1}
												<div class="detail-item">
													<dt class="detail-term muted">Weight</dt>
													<dd class="detail-val tabular-nums">{formatPoints(sv.weight)}×</dd>
												</div>
											{/if}
											{#if sv.penalty_pct !== null && sv.penalty_pct !== 0}
												<div class="detail-item">
													<dt class="detail-term muted">Penalty</dt>
													<dd class="detail-val tabular-nums">−{formatPoints(sv.penalty_pct)}%</dd>
												</div>
											{/if}
										</dl>
										{#if courseId}
											<a
												class="open-link type-label-md"
												href={`/classes/${encodeURIComponent(courseId)}/sv/${encodeURIComponent(sv.gradebook_id)}`}
												onpointerdown={() => {
													if (tName) uiStore.armTitleTransition(tName);
												}}
												onclick={() => {
													if (tName) uiStore.armTitleTransition(tName);
												}}
											>
												Open assignment →
											</a>
										{/if}

										{#if sv.notes}
											<p class="detail-note type-body-sm">
												<span class="muted">Notes:</span> {sv.notes}
											</p>
										{/if}

										{#if linkedItems.length > 0}
											<div class="detail-links">
												{#each linkedItems as link (`detail-${link.gc_course_id}/${link.gc_coursework_id}`)}
													<a
														class="btn btn-ghost btn-sm detail-link"
														href={`/classes/${encodeURIComponent(link.gc_course_id)}/assignments/${encodeURIComponent(link.gc_coursework_id)}`}
													>
														Open in Classroom
													</a>
												{/each}
											</div>
										{/if}

										<div class="detail-actions">
											<div class="type-switcher">
												<span class="type-label-md muted" id={domId('type-lbl', r.id)}>Type</span>
												<button
													type="button"
													class="belt-btn"
													class:is-test={testInfo.isTest}
													aria-pressed={testInfo.isTest}
													aria-label={`Assignment type: ${testInfo.isTest ? 'Test' : 'Assignment'}. Switch to ${testInfo.isTest ? 'Assignment' : 'Test'}`}
													onclick={() => onVoteTest?.(itemId, testInfo.isTest ? -1 : 1)}
												>
													<span class="belt-window" aria-hidden="true">
														<span class="belt-track" class:shifted={testInfo.isTest}>
															<span class="belt-sign belt-assignment">Assignment</span>
															<span class="belt-sign belt-test">Test</span>
														</span>
													</span>
												</button>
												{#if hint}
													<span class="type-label-md muted">{hint}</span>
												{/if}
											</div>

											{#if ignored}
												<button
													type="button"
													class="btn btn-ghost btn-sm"
													onclick={() => handleUnignoreInDue(itemId)}
												>
													Unignore in Due
												</button>
											{:else if showIgnore}
												<button
													type="button"
													class="btn btn-ghost btn-sm due-quiet-btn"
													onclick={() => handleIgnoreInDue(itemId)}
												>
													Ignore in Due
												</button>
											{/if}
										</div>
									</div>
								</div>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	{/if}

	{#if hypoOn}
	<div class="add" transition:slide={{ duration: flipDuration(260), easing: cubicOut }}>
		{#if adding === 'bottom'}
			{@render addForm()}
		{:else}
			<button type="button" id={`${uid}-add`} class="btn btn-ghost btn-sm add-btn" onclick={() => startAdding('bottom')}>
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

	.section-head-actions {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}

	.head-add-btn {
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		margin: -6px calc(var(--space-compact) * -1) -6px 0;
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

	.empty-filtered {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.empty-msg {
		margin: 0;
	}

	/* ---- Collapsible Categories ---- */

	.cat-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-height: 44px;
		padding: var(--space-compact) var(--space-md);
		border: 0;
		border-radius: var(--radius-lg);
		background: transparent;
		color: var(--color-on-surface);
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.cat-toggle:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.cat-toggle .section-title {
		padding: 0;
	}

	.cat-toggle-label {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	@media (hover: hover) and (pointer: fine) {
		.cat-toggle:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.chevron {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
		transition: transform 200ms var(--ease-enter, cubic-bezier(0.23, 1, 0.32, 1));
	}

	.chevron.rotated {
		transform: rotate(180deg);
	}

	.collapse-panel {
		display: grid;
		grid-template-rows: 1fr;
		opacity: 1;
		transition:
			grid-template-rows 220ms var(--ease-enter, cubic-bezier(0.23, 1, 0.32, 1)),
			opacity 180ms ease-out;
	}

	.collapse-panel.collapsed {
		grid-template-rows: 0fr;
		opacity: 0;
	}

	.collapse-inner {
		overflow: hidden;
		min-height: 0;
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

	.asg-row.expandable {
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		.asg-row.expandable:hover > th,
		.asg-row.expandable:hover > td {
			background-color: var(--color-surface-container-high);
		}
	}

	.asg-row.expanded > th,
	.asg-row.expanded > td {
		background-color: var(--color-surface-container-low);
	}

	.name-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-xs);
	}

	.expand-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		min-width: 28px;
		min-height: 28px;
		margin: -4px -4px -4px 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.expand-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.expand-btn:hover {
			background-color: var(--color-surface-container);
			color: var(--color-on-surface);
		}
	}

	/* ---- Expanded SV detail drawer ---- */

	.grid td.detail-cell {
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
	}

	.detail-animate {
		display: grid;
		grid-template-rows: 1fr;
		animation: detail-open 200ms var(--ease-enter, cubic-bezier(0.23, 1, 0.32, 1));
	}

	@keyframes detail-open {
		from {
			grid-template-rows: 0fr;
			opacity: 0;
		}
		to {
			grid-template-rows: 1fr;
			opacity: 1;
		}
	}

	.detail-inner {
		overflow: hidden;
		min-height: 0;
		padding: var(--space-compact) var(--space-md) var(--space-md);
		display: flex;
		flex-direction: column;
		gap: var(--space-compact);
	}

	.detail-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: var(--space-sm) var(--space-md);
		margin: 0;
	}

	.detail-item {
		min-width: 0;
	}

	.detail-term {
		font-size: 12px;
		line-height: 1.2;
		margin-bottom: 2px;
	}

	.detail-val {
		margin: 0;
		font-size: 13px;
		line-height: 1.35;
		color: var(--color-on-surface);
		overflow-wrap: anywhere;
	}

	.detail-note {
		margin: 0;
		max-width: 65ch;
		padding-left: var(--space-sm);
		border-left: 2px solid var(--color-outline-variant);
	}

	.detail-links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.detail-link {
		text-decoration: none;
	}

	.detail-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		padding-top: var(--space-xs);
		border-top: 1px solid var(--color-outline-variant);
	}

	/* ---- Sideways belt-driven Assignment ↔ Test switcher ---- */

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
		padding: var(--space-xs) var(--space-compact);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
		color: var(--color-on-surface);
		background-color: var(--color-surface);
	}

	.belt-test {
		background-color: var(--color-primary-container, var(--color-secondary-container));
		color: var(--color-on-primary-container, var(--color-on-secondary-container));
	}

	@media (hover: hover) and (pointer: fine) {
		.belt-btn {
			min-height: 32px;
		}

		.belt-btn:hover .belt-window {
			border-color: var(--color-outline);
		}
	}

	.due-quiet-btn {
		color: var(--color-on-surface-variant);
	}

	@media (prefers-reduced-motion: reduce) {
		.chevron,
		.collapse-panel,
		.belt-window,
		.belt-track {
			transition: none;
		}

		.detail-animate {
			animation: none;
		}

		.belt-btn:active .belt-window {
			transform: none;
		}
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

	.score-line {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-sm);
	}

	/* Low-saturation grade change: text only, no pill, so it never outweighs the score. */
	.impact {
		font-size: 12px;
		font-weight: 500;
		line-height: 1.3;
		white-space: nowrap;
	}

	.impact.up {
		color: var(--color-delta-up);
	}

	.impact.down {
		color: var(--color-delta-down);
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

	.open-link {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		color: var(--color-primary);
		font-weight: 600;
		text-decoration: none;
	}

	.open-link:hover {
		text-decoration: underline;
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

		.input {
			font-size: 16px;
		}
	}
</style>
