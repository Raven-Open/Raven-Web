<script lang="ts">
	/**
	 * Category breakdown and assignment table for the Grades tab (CHANGES.md #16, #27).
	 * Right-aligned tabular numbers, hairlines between rows only, and
	 * two-line rows on phones. With the page's single Hypothetical switch on, every score becomes an
	 * inline editor; edited and added rows keep the real score visible and muted beside it.
	 */
	import { tick, type Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade, slide } from 'svelte/transition';
	import Select from '$lib/components/Select.svelte';
	import NumberFlow from '@number-flow/svelte';
	import { fadeDuration, flipDuration, prefersReducedMotion } from '$lib/ui/motion';
	import { CELL_SPIN_TIMING, GRADE_OPACITY_TIMING, GRADE_TRANSFORM_TIMING } from '$lib/ui/numberFlow';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { findIgnoredDueItemId, inferCourseIdFromItemId } from '$lib/due/ignored';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { itemTitleTransitionName } from '$lib/styles/classColors';
	import type { AssignmentLinkDto } from '$lib/api/matching';
	import type { CourseGradesResponse, GradeTestSignal, SvAssignment } from '$lib/api/studentvue';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import {
		applyHypothetical,
		toCalcAssignment,
		type AddedRowPatch,
		type AssignmentStatus,
		type CalcAssignment,
		type HypotheticalAddition,
		type HypotheticalEdit,
		type WhatIfResult
	} from '$lib/grades/calcs';
	import { formatAssignmentPercent, formatAssignmentScore } from '$lib/grades/assignmentScore';
	import { rowScoreDisplay } from '$lib/grades/rowScore';
	import { assignmentTitle, formatDate, formatPercent, formatPoints } from '$lib/format';
	import { readCategoriesPreference, resolveCategoriesCollapsed, writeCategoriesCollapsed } from './categoriesCollapse';
	import {
		dropRuleText,
		formatImpactDelta,
		formatPenaltyPercent,
		parseScoreInput,
		shouldShowRowToggles,
		type GradeFilter
	} from './helpers';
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
		onPatch: (id: string, patch: HypotheticalEdit & AddedRowPatch) => void;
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
		/** When true, overrides per-value blur while "Blur grades" is enabled (header "Show grades" toggle). */
		revealAll?: boolean;
		/** Rendered between the category breakdown and the assignments (what-if bar, solver). */
		between?: Snippet;
		/** The `grades_redesign` layout: assignment tiles first, breakdown below or in a side rail. */
		redesigned?: boolean;
		/** Grade trend for the redesigned side rail (wide screens only); leave out when it is drawn elsewhere or has nothing to draw. */
		trend?: Snippet;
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
		revealAll = false,
		between,
		redesigned = false,
		trend
	}: Props = $props();

	type AriaRole = 'table' | 'rowgroup' | 'row' | 'columnheader' | 'rowheader' | 'cell';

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
		const s = slide(node, { duration: flipDuration(320), easing: cubicOut });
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
		// Added rows always show, so a fresh blank row from + never lands hidden behind a filter.
		rows.filter(
			(r) => r.added || (matchesFilter(r, filter) && matchesCategory(r, categoryFilter) && matchesSearch(r, searchQuery))
		)
	);

	// ---- Categories collapse (per-device memory) ----

	/** What the student last chose on this device; null until they touch the toggle. */
	let categoriesPreference = $state(readCategoriesPreference());
	/** Same breakpoint as the `.grades-rail` side column. */
	const railWide = new MediaQuery('min-width: 1200px', false);
	const categoriesCollapsed = $derived(
		resolveCategoriesCollapsed(categoriesPreference, redesigned && railWide.current)
	);

	function toggleCategories() {
		categoriesPreference = !categoriesCollapsed;
		writeCategoriesCollapsed(categoriesPreference);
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
		if (!courseId || !r.sv) return false;
		if (r.sv.is_missing) return true;
		if (r.status !== 'ungraded' || !r.sv.due_date) return false;
		const linkedItems = classroomLinks.get(r.id) ?? [];
		if (linkedItems.length > 0 || Boolean(r.sv.google_assignment_url)) return false;
		const dueKey = toSchoolDateKey(r.sv.due_date);
		const todayKey = toSchoolDateKey(new Date().toISOString());
		return Boolean(dueKey && todayKey && dueKey < todayKey);
	}

	function handleIgnoreInDue(itemId: string) {
		void ignoredDueStore.ignore(itemId, { courseId });
		uiStore.showToast({
			message: 'Ignored in Due.',
			undoLabel: 'Undo',
			onUndo: () => {
				void ignoredDueStore.restore(itemId, { courseId });
			}
		});
	}

	function handleUnignoreInDue(targetId: string) {
		const targetCourseId = inferCourseIdFromItemId(targetId) || courseId;
		void ignoredDueStore.restore(targetId, { courseId: targetCourseId });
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

	/** StudentVUE's own fields for a row, for the shared score formatter. */
	function svScoreInput(sv: SvAssignment) {
		return {
			score: sv.score,
			pointsEarned: sv.points_earned,
			pointsPossible: sv.points_possible,
			percent: sv.percent
		};
	}

	/** The real score as StudentVUE shows it (the muted "Real …" text beside an edited row). */
	function realScore(r: Row): string {
		if (!r.sv) return '—';
		return formatAssignmentScore(svScoreInput(r.sv)).points;
	}

	/**
	 * What a row's score column shows. Normal mode: StudentVUE's score text and percent win, and a
	 * Missing item with no score reads "— / 55". Hypothetical mode (and edited or added rows):
	 * the calculator's numbers, so score, percent and the missing style always agree.
	 */
	function rowDisplay(r: Row) {
		return rowScoreDisplay({
			hypoOn,
			edited: r.edited,
			added: r.added,
			sv: r.sv ? svScoreInput(r.sv) : null,
			status: r.status,
			calc: r.calc,
			result: live.assignments[r.id] ?? null
		});
	}

	function shownScore(r: Row): string {
		return rowDisplay(r).points;
	}

	function rowPercentValue(r: Row): number | null {
		return rowDisplay(r).percent;
	}

	function rowPercent(r: Row): string | null {
		const val = rowPercentValue(r);
		return val === null ? null : formatAssignmentPercent(val);
	}

	// ---- Layout transition when toggling Hypothetical mode (rows widen & grow) ----

	/** What moves with a row: its whole tile when redesigned, so border and background travel with the content. */
	function flipTarget(row: HTMLElement): HTMLElement {
		return (redesigned && row.closest<HTMLElement>('tbody.asg-group')) || row;
	}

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
			const rect = flipTarget(row).getBoundingClientRect();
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
		// Turning Hypothetical on eases in slowly; turning it off is quicker.
		const moveMs = isHypo ? 480 : 280;
		const scoreMs = isHypo ? 440 : 280;
		const nameMs = isHypo ? 380 : 280;
		const newHeight = surface.getBoundingClientRect().height;
		if (Math.abs(newHeight - snap.surfaceHeight) > 1 && typeof surface.animate === 'function') {
			// `clip` isn't a scroll container, so the redesigned column labels stay stuck while it runs.
			surface.style.overflow = redesigned ? 'visible clip' : 'hidden';
			const anim = surface.animate(
				[{ height: `${snap.surfaceHeight}px` }, { height: `${newHeight}px` }],
				{ duration: moveMs, easing }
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
			const mover = flipTarget(row);
			const rect = mover.getBoundingClientRect();
			const dy = prev.top - rect.top;
			if (Math.abs(dy) > 1) {
				mover.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], {
					duration: moveMs,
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
					{ duration: scoreMs, easing }
				);
			}

			const nameEl = row.querySelector<HTMLElement>('th.name-cell');
			if (nameEl && prev.nameWidth > 0 && typeof nameEl.animate === 'function') {
				const newNameWidth = nameEl.getBoundingClientRect().width;
				const widthDelta = prev.nameWidth - newNameWidth;
				if (Math.abs(widthDelta) > 4) {
					nameEl.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: nameMs, easing: 'ease-out' });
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

	const hasRailContent = $derived((data.is_weighting_on && categoryRows.length > 0) || Boolean(trend));

	function ariaRole(role: AriaRole): AriaRole | undefined {
		return redesigned ? role : undefined;
	}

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

	/** With Blur grades on, a real (unedited) score stays hidden until the student taps into it or toggles "Show grades". */
	function earnedBlurred(r: Row): boolean {
		return privacyStore.blurGrades && !revealAll && !r.edited && !r.added && focusedField !== `earned:${r.id}`;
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

	/** Typing "/" in the earned box moves to the possible box, like the slash between them. */
	function jumpToPossible(event: KeyboardEvent, id: string) {
		if (event.key !== '/') return;
		event.preventDefault();
		const possible = document.getElementById(domId('possible', id)) as HTMLInputElement | null;
		possible?.focus();
		possible?.select();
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

	/** Each + appends a blank row straight into the table; the student fills it in place. */
	async function addRow() {
		const lastCategory = additions[additions.length - 1]?.categoryId;
		const id = onAdd({
			name: '',
			categoryId: lastCategory ?? data.categories[0]?.id ?? null,
			earned: null,
			possible: null,
			isExtraCredit: false
		});
		await tick();
		const input = document.getElementById(domId('name', id));
		input?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
		input?.focus({ preventScroll: true });
	}
</script>

<!-- How much this assignment moved the class grade from the one before it; follows hypothetical edits. -->
{#snippet impactValue(impact: number | null, title: string, graded: boolean)}
	{@const fmt = formatImpactDelta(impact, whatIf.uncertain)}
	{#if !fmt}
		{#if graded}
			<span class="impact flat">–%<span class="sr-only"> no change to class grade</span></span>
		{/if}
	{:else}
		<span class="impact tabular-nums" class:up={impact !== null && impact > 0} class:down={impact !== null && impact < 0}>
			<GradeValue
				value={fmt.text}
				ariaLabel={whatIf.uncertain ? `Reveal estimated grade change for ${title}` : `Reveal grade change for ${title}`}
				revealedOverride={revealAll}
			>
				{#if hypoOn && impact !== null}
					<NumberFlow
						prefix={fmt.prefix}
						value={impact / 100}
						format={{ style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: fmt.places }}
						spinTiming={CELL_SPIN_TIMING}
						transformTiming={GRADE_TRANSFORM_TIMING}
						opacityTiming={GRADE_OPACITY_TIMING}
					/>
				{:else}
					{fmt.text}
				{/if}
			</GradeValue>
			<span class="sr-only">{whatIf.uncertain ? ' estimated change to class grade' : ' change to class grade'}</span>
		</span>
	{/if}
{/snippet}

<!-- Hypothetical-mode chips, inline beside the assignment name so rows don't grow. -->
{#snippet rowToggles(r: Row, title: string)}
	<span class="toggles">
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
			<button
				type="button"
				class="chip"
				aria-pressed={r.calc.isExtraCredit}
				onclick={() => onPatch(r.id, { isExtraCredit: !r.calc.isExtraCredit })}
			>
				Extra credit<span class="sr-only">: {title}</span>
			</button>
			<button type="button" class="chip" onclick={() => removeRow(r)}>
				Remove<span class="sr-only"> {title}</span>
			</button>
		{:else if r.edited}
			<button type="button" class="chip" onclick={() => removeRow(r)}>
				Undo edit<span class="sr-only"> for {title}</span>
			</button>
		{/if}
	</span>
{/snippet}

{#snippet categoriesSection()}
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
												{weight ? `${weight} of grade · ` : ''}<GradeValue value={points} ariaLabel={`Reveal ${c.name} points`} revealedOverride={revealAll} />
											</span>
											{#if c.drop}<span class="sub muted">{c.drop}</span>{/if}
										</th>
										{#if data.is_weighting_on}
											<td class="num wide tabular-nums">{weight ?? '—'}</td>
										{/if}
										<td class="num wide tabular-nums">
											<GradeValue value={points} ariaLabel={`Reveal ${c.name} points`} revealedOverride={revealAll} />
										</td>
										<td class="num tabular-nums">
											<GradeValue value={formatPercent(c.percent)} ariaLabel={`Reveal ${c.name} percent`} revealedOverride={revealAll}>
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
													revealedOverride={revealAll}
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
{/snippet}

<!-- One assignment: its row, plus the detail row while expanded. -->
{#snippet assignmentRows(r: Row)}
	{@const title = r.added && !r.name.trim() ? 'Hypothetical assignment' : assignmentTitle(r.name)}
	{@const score = shownScore(r)}
	{@const pctVal = rowPercentValue(r)}
	{@const pct = pctVal === null ? null : formatAssignmentPercent(pctVal)}
	{@const hypo = r.edited || r.added}
	{@const expandable = r.sv !== null}
	{@const isExpanded = expandable && expandedId === r.id}
	{@const showRowToggles = shouldShowRowToggles(hypoOn, r, isExpanded)}
	{@const latePenalty = formatPenaltyPercent(r.sv?.penalty_pct)}
	{@const linkedItems = classroomLinks.get(r.id) ?? []}
	{@const impact = impacts.get(r.id) ?? null}
	{@const tName = r.sv ? itemTitleTransitionName('sv', r.sv.gradebook_id) : null}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
	<tr
		id={domId('row', r.id)}
		role={ariaRole('row')}
		tabindex="-1"
		class="asg-row"
		class:hypo
		class:expandable
		class:expanded={isExpanded}
		in:fade={{ duration: redesigned ? 0 : fadeDuration(150) }}
		onclick={(e) => onRowClick(e, r)}
	>
		<th scope="row" role={ariaRole('rowheader')} class="name-cell">
			{#if r.added}
				<!-- A row added with +: named and filed in place. -->
				<div class="added-fields">
					<input
						id={domId('name', r.id)}
						class="input added-name"
						type="text"
						autocomplete="off"
						enterkeyhint="next"
						placeholder="Hypothetical assignment"
						aria-label="Assignment name"
						value={r.name}
						oninput={(e) => onPatch(r.id, { name: e.currentTarget.value })}
					/>
					{#if data.categories.length > 0}
						<Select
							class="added-category"
							ariaLabel={`Category for ${title}`}
							value={r.calc.categoryId ?? ''}
							options={data.categories.map((c) => ({ value: c.id, label: c.name }))}
							onchange={(v) => onPatch(r.id, { categoryId: v || null })}
						/>
					{/if}
				</div>
			{:else}
			<div class="name-head">
				<span class="name-main">
					<span
						class="asg-name"
						style:view-transition-name={tName && uiStore.activeTitleTransition === tName ? tName : undefined}
					>{title}</span>
					{#if showRowToggles}{@render rowToggles(r, title)}{/if}
				</span>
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
			{/if}
			{#if r.added || (r.calc.isMissing && !showRowToggles) || r.sv?.is_late || (r.calc.isExcused && !showRowToggles) || isDropped(r) || r.calc.isExtraCredit || !r.calc.isForGrading || linkedItems.length > 0}
				<span class="badges" in:growIn>
					{#if r.added}<span class="badge badge-primary">Hypothetical</span>{/if}
					{#if r.calc.isMissing && !showRowToggles}<span class="badge badge-error">Missing</span>{/if}
					{#if r.sv?.is_late}<span class="badge">Late{latePenalty ? ` ${latePenalty}` : ''}</span>{/if}
					{#if r.calc.isExcused && !showRowToggles}<span class="badge">Excused</span>{/if}
					{#if isDropped(r)}<span class="badge">Dropped</span>{/if}
					{#if r.calc.isExtraCredit && !r.added}<span class="badge">Extra credit</span>{/if}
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
					<!-- Added rows: Extra credit / Remove share the Hypothetical badge's line, on the right. -->
					{#if r.added && showRowToggles}{@render rowToggles(r, title)}{/if}
				</span>
			{/if}
			{#if r.sv?.notes}
				<span class="note type-body-sm"><span class="muted">Teacher note:</span> {r.sv.notes}</span>
			{/if}
		</th>
		<td role={ariaRole('cell')} class="num col-impact tabular-nums">
			{@render impactValue(impact, title, r.status === 'counted' || r.status === 'dropped')}
		</td>
		<td role={ariaRole('cell')} class="num score-cell">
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
							onkeydown={(e) => jumpToPossible(e, r.id)}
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
					<!-- Phones while editing: the Change column is hidden, so the change sits here. -->
					<span class="impact-inline">
						{@render impactValue(impact, title, r.status === 'counted' || r.status === 'dropped')}
					</span>
					{#if r.edited}
						<span class="real-score muted">
							Real <GradeValue value={realScore(r)} ariaLabel={`Reveal real score for ${title}`} revealedOverride={revealAll} />
						</span>
					{/if}
					{#if pct}
						<span class="pct-inline muted">
							<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} revealedOverride={revealAll}>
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
					<GradeValue
						value={score}
						ariaLabel={`Reveal score for ${title}`}
						revealedOverride={revealAll}
						class={['score', rowDisplay(r).missing && 'score-missing', isDropped(r) && 'score-dropped']
							.filter(Boolean)
							.join(' ')}
					/>
					{#if pct}
						<span class="pct-inline muted">
							<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} revealedOverride={revealAll}>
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
		<td role={ariaRole('cell')} class="num col-pct tabular-nums">
			{#if pct}
				<GradeValue value={pct} ariaLabel={`Reveal percent for ${title}`} revealedOverride={revealAll}>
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
		{@const ignoredItemId = courseId !== '' ? findIgnoredDueItemId(itemId, linkedItems, (id) => ignoredDueStore.isIgnored(id)) : null}
		{@const ignored = ignoredItemId !== null}
		{@const showIgnore = !ignored && canIgnoreInDue(r)}
		<tr role={ariaRole('row')} class="detail-row">
			<td role={ariaRole('cell')} colspan="4" class="detail-cell">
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
							{#if latePenalty}
								<div class="detail-item">
									<dt class="detail-term muted">Penalty</dt>
									<dd class="detail-val tabular-nums">{latePenalty}</dd>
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

							{#if ignored && ignoredItemId}
								<button
									type="button"
									class="btn btn-ghost btn-sm"
									onclick={() => handleUnignoreInDue(ignoredItemId)}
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
{/snippet}

{#snippet assignmentsSection()}
	<section
		bind:this={asgSurfaceEl}
		class:surface={!redesigned}
		class:asg-list={redesigned}
		aria-labelledby="asg-h"
	>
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
							onclick={addRow}
						>
							<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
								<path d="M12 5v14M5 12h14" />
							</svg>
						</button>
					{/if}
				</div>
			{/if}
		</header>

		{#if rows.length === 0}
			<p class="empty type-body muted">No assignments this grading period yet.</p>
		{:else if visibleRows.length === 0}
			<div class="empty empty-filtered">
				<p class="type-body muted empty-msg">No assignments match those filters.</p>
				{#if onClearFilters}
					<button type="button" class="btn btn-ghost btn-sm" onclick={onClearFilters}>Clear filters</button>
				{/if}
			</div>
		{:else}
			<!-- The tiles override `display`, which drops native table semantics in Safari; the roles restore them. -->
			<table class="grid asg" class:editing={hypoOn} role={ariaRole('table')}>
				<thead role={ariaRole('rowgroup')}>
					<tr role={ariaRole('row')}>
						<th scope="col" role={ariaRole('columnheader')}>Assignment</th>
						<th scope="col" role={ariaRole('columnheader')} class="num col-impact">{whatIf.uncertain ? 'Change (est.)' : 'Change'}</th>
						<th scope="col" role={ariaRole('columnheader')} class="num">Score</th>
						<th scope="col" role={ariaRole('columnheader')} class="num col-pct">Percent</th>
					</tr>
				</thead>
				{#if redesigned}
					<!-- One tile per assignment; its row and detail row share the tile's border. -->
					{#each visibleRows as r (r.id)}
						<tbody
							role={ariaRole('rowgroup')}
							class="asg-group"
							class:added={r.added}
							class:edited={r.edited}
							class:expandable={r.sv !== null}
							class:expanded={r.sv !== null && expandedId === r.id}
							in:fade={{ duration: fadeDuration(150) }}
						>
							{@render assignmentRows(r)}
						</tbody>
					{/each}
				{:else}
					<tbody>
						{#each visibleRows as r (r.id)}
							{@render assignmentRows(r)}
						{/each}
					</tbody>
				{/if}
			</table>
		{/if}

		{#if hypoOn}
		<div
			class="add"
			in:slide={{ duration: flipDuration(420), easing: cubicOut }}
			out:slide={{ duration: flipDuration(220), easing: cubicOut }}
		>
			<button type="button" id={`${uid}-add`} class="btn btn-ghost btn-sm add-btn" onclick={addRow}>
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
					<path d="M12 5v14M5 12h14" />
				</svg>
				Add hypothetical assignment
			</button>
		</div>
		{/if}
	</section>
{/snippet}

{#if redesigned}
	<!-- Assignments come first in the DOM; the breakdown sits below them, or beside them on wide screens. -->
	<div class="grades-layout" class:has-rail={hasRailContent}>
		<div class="grades-main">
			{@render between?.()}
			{@render assignmentsSection()}
		</div>
		{#if hasRailContent}
			<div class="grades-rail">
				<!-- First, so it stays put when Categories expands or collapses. -->
				{@render trend?.()}
				{@render categoriesSection()}
			</div>
		{/if}
	</div>
{:else}
	{@render categoriesSection()}

	{@render between?.()}

	{@render assignmentsSection()}
{/if}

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
			grid-template-rows 340ms var(--ease-enter, cubic-bezier(0.22, 1, 0.36, 1)),
			opacity 280ms ease-out;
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

	/*
	 * One first line for every cell of a row: the title, chips and chevron, the change, the score
	 * (or its inputs) and the percent all center on a line `--lead` tall. Text height normally; the
	 * input height while editing (44px touch, 36px with a mouse).
	 */
	.asg {
		--lead: 20px;
	}

	.asg.editing {
		--lead: 44px;
	}

	@media (hover: hover) and (pointer: fine) {
		.asg.editing {
			--lead: 36px;
		}
	}

	/* Top-aligned: everything lines up with the title's first line, even when the title wraps. */
	.name-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-xs);
		min-height: var(--lead);
	}

	.asg.editing .expand-btn {
		min-height: var(--lead);
		margin-block: 0;
	}

	.asg td.col-impact,
	.asg td.col-pct {
		line-height: var(--lead);
	}

	.asg td.col-impact .impact {
		line-height: inherit;
	}

	.score-stack :global(.score) {
		line-height: var(--lead);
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

	@media (pointer: coarse) {
		.expand-btn {
			position: relative;
		}

		.expand-btn::before {
			content: '';
			position: absolute;
			inset: -8px;
		}

		.asg.editing .expand-btn::before {
			inset: 0 -8px;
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
		animation: detail-open var(--duration-enter, 340ms) var(--ease-enter, cubic-bezier(0.22, 1, 0.36, 1));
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

	/* 20px lines, with the first one centered in the row's `--lead` line. */
	.asg-name {
		display: block;
		line-height: 20px;
		padding-block: calc((var(--lead, 20px) - 20px) / 2);
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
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

	/* Its own column, right-aligned, so every change lines up under the one above. */
	.grid .col-impact {
		min-width: 5.5rem;
		white-space: nowrap;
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

	.impact.flat {
		color: var(--color-on-surface-variant);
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
		/* Exactly the row's first line (the global .input padding would make it taller). */
		height: var(--lead);
		min-height: 0;
		padding-block: 0;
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
			font-size: 14px;
		}
	}

	/* Title and hypothetical chips share one line (wrapping only when narrow). */
	.name-main {
		display: flex;
		flex: 1 1 auto;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-xs) var(--space-sm);
		min-width: 0;
	}

	.impact-inline {
		display: none;
		line-height: 1.3;
	}

	/* Wider screens: a long title wraps beside the chips, which stay on the first line. */
	@media (min-width: 640px) {
		.name-main {
			flex-wrap: nowrap;
		}

		.name-main .asg-name {
			flex: 1 1 auto;
			min-width: 0;
		}

		.name-main .toggles {
			flex-wrap: nowrap;
			flex-shrink: 0;
		}
	}

	/* Pushed to the far side of the name cell (beside the chevron), not against the title. */
	.toggles {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
		margin-left: auto;
	}

	/* Added rows: right after the Hypothetical badge, and badge-sized so that line stays short. */
	.badges .toggles {
		margin-left: 0;
	}

	.badges .toggles .chip {
		min-height: 26px;
		padding: 0 10px;
		font-size: 12px;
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

	/* Name and category of a row added with +, edited in place. */
	.added-fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs) var(--space-sm);
		max-width: 32rem;
	}

	.added-name {
		flex: 2 1 12rem;
		height: var(--lead);
		min-height: 0;
		padding-block: 0;
		font-weight: 600;
	}

	.added-fields :global(.added-category) {
		flex: 1 1 9rem;
		width: auto;
		--select-height: var(--lead);
		min-height: 0;
	}

	@media (max-width: 639px) {
		.grid th,
		.grid td {
			padding-inline: var(--space-compact);
		}

		.grid .col-impact {
			width: 4rem;
		}

		/* Editing on a phone: inputs need the room, so the change moves under them. */
		.asg.editing .col-impact {
			display: none;
		}

		.asg.editing .impact-inline {
			display: block;
		}

		.asg.editing .num-input {
			width: 3.5rem;
		}

		/* Chips take their own full-width line under the title, not the sliver beside the chevron. */
		.name-head {
			flex-wrap: wrap;
		}

		.name-main {
			display: contents;
		}

		.name-head .asg-name {
			flex: 1 1 0;
			min-width: 0;
			order: 1;
		}

		.name-head .expand-btn {
			order: 2;
		}

		.name-head .toggles {
			order: 3;
			flex-basis: 100%;
			margin-left: 0;
		}

		.input {
			font-size: 16px;
		}
	}

	/* ---- Redesigned layout (`grades_redesign`): assignments first, breakdown below or beside ---- */

	.grades-layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
		align-items: start;
		min-width: 0;
	}

	.grades-main,
	.grades-rail {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.grades-rail {
		gap: var(--space-md);
		container-type: inline-size;
	}

	/* Match the assignment tiles' card surface so the right rail sits at the same elevation layer. */
	.grades-rail .surface {
		border: 1.5px solid var(--color-card-border, var(--color-outline-variant));
		box-shadow: var(--shadow-card, none);
		background-color: var(--color-card);
	}

	.grades-rail :global(.trend) {
		padding: var(--space-md);
		border: 1.5px solid var(--color-card-border, var(--color-outline-variant));
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		box-shadow: var(--shadow-card, none);
	}

	@media (min-width: 1200px) {
		.grades-layout.has-rail {
			grid-template-columns: minmax(0, 1fr) 320px;
		}

		.grades-rail {
			position: sticky;
			top: calc(var(--topbar-h, 0px) + var(--space-md));
		}
	}

	/* The rail is narrow at any window width, so Weight and Points fold under the category name there. */
	@container (max-width: 420px) {
		.grades-rail .cats .wide {
			display: none;
		}

		.grades-rail .cats .narrow {
			display: block;
		}

		.grades-rail .cats th,
		.grades-rail .cats td {
			padding-inline: var(--space-compact);
		}

		.grades-rail .cats th:first-child {
			padding-left: var(--space-md);
		}

		.grades-rail .cats :is(th, td):last-child {
			padding-right: var(--space-md);
		}

		/* The trend's title and dates share the line without its hover-only cue. */
		.grades-rail :global(.trend-expand) {
			flex-wrap: wrap;
			gap: 0 var(--space-sm);
		}

		.grades-rail :global(.trend-cue) {
			display: none;
		}
	}

	/* ---- Redesigned assignment tiles ---- */

	.asg-list .section-head {
		padding: 0 0 var(--space-xs);
		min-height: 36px;
	}

	.asg-list .section-title {
		font-size: 20px;
		font-weight: 700;
		line-height: 28px;
		letter-spacing: -0.015em;
	}

	.asg-list .head-add-btn {
		margin: 0;
	}

	.asg-list .empty {
		padding: var(--space-sm) 0;
		border-top: 0;
	}

	.asg-list .asg {
		--row-columns: minmax(0, 1fr) auto;
		--row-gap: var(--space-compact);
		--row-pad-x: var(--space-compact);
		position: relative;
		display: block;
	}

	.asg-list .asg th,
	.asg-list .asg td {
		min-width: 0;
		padding: 0;
		border-top: 0;
		background-color: transparent;
	}

	.asg-list .asg thead tr,
	.asg-list .asg-row {
		display: grid;
		grid-template-columns: var(--row-columns);
		column-gap: var(--row-gap);
		align-items: start;
	}

	/* Phones: hidden from view only, so cells keep their column headers in a screen reader. */
	.asg-list .asg thead {
		position: absolute;
		display: block;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
	}

	.asg-group {
		display: block;
		margin-bottom: var(--space-sm);
		border: 1.5px solid var(--color-card-border, var(--color-outline-variant));
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		box-shadow: var(--shadow-card, none);
	}

	.asg-group:last-child {
		margin-bottom: 0;
	}

	.asg-group.edited {
		border-color: color-mix(in srgb, var(--color-primary) 50%, var(--color-card-border, var(--color-outline-variant)));
	}

	.asg-group.added {
		border-style: dashed;
		border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-card-border, var(--color-outline-variant)));
	}

	@media (hover: hover) and (pointer: fine) {
		.asg-group.expandable:hover {
			border-color: var(--color-outline);
		}
	}

	.asg-list .asg-row {
		align-content: center;
		height: auto;
		min-height: 56px;
		padding: var(--space-compact) var(--row-pad-x);
		border-radius: var(--radius-lg);
	}

	.asg-list .asg-row:focus-visible {
		outline-offset: -2px;
	}

	/* The tile's own border and background carry these states. */
	.asg-list .asg-row > th,
	.asg-list .asg-row.expandable:hover > th,
	.asg-list .asg-row.expandable:hover > td {
		box-shadow: none;
		background-color: transparent;
	}

	.asg-list .detail-row {
		display: block;
	}

	.asg-list .asg td.detail-cell {
		display: block;
		border-top: 1px solid var(--color-outline-variant);
	}

	.asg-list .detail-inner {
		padding-inline: var(--row-pad-x);
	}

	.asg-list .name-head .toggles {
		margin-bottom: var(--space-xs);
	}

	/* A long StudentVUE score text wraps in its column instead of running over the change. */
	.asg-list .score-stack :global(.score) {
		white-space: normal;
	}

	/* An error wraps to the inputs' width and never widens the score column. */
	.asg-list .field-error {
		width: 0;
		min-width: 100%;
		white-space: normal;
	}

	.asg-list .add {
		padding: var(--space-sm) 0 0;
		border-top: 0;
	}

	.asg-list .add-btn {
		width: 100%;
		min-height: 48px;
		margin-left: 0;
		border: 1px dashed var(--color-outline-variant);
		border-radius: var(--radius-lg);
	}

	@media (hover: hover) and (pointer: fine) {
		.asg-list .add-btn:hover {
			border-color: var(--color-outline);
		}
	}

	@media (max-width: 639px) {
		/* The change sits under the score; the name spans both lines, and any spare height stays below. */
		.asg-list .asg-row {
			grid-template-rows: auto minmax(0, 1fr);
		}

		.asg-list .name-cell {
			grid-area: 1 / 1 / span 2;
		}

		.asg-list .asg-row > .score-cell {
			grid-area: 1 / 2;
		}

		.asg-list .asg-row > .col-impact {
			grid-area: 2 / 2;
			width: auto;
			line-height: 1.3;
		}
	}

	@media (min-width: 640px) {
		.asg-list .asg {
			--row-columns: minmax(0, 1fr) 5.5rem 6.25rem 4.75rem;
			--row-gap: var(--space-md);
			--row-pad-x: var(--space-md);
		}

		.asg-list .asg.editing {
			--row-columns: minmax(0, 1fr) 5.5rem 11.5rem 4.75rem;
		}

		/* Quiet column labels that stay under the pinned bars while the tiles scroll. */
		.asg-list .asg thead {
			position: sticky;
			top: calc(var(--topbar-h, 0px) + var(--class-head-h, 0px));
			z-index: 5;
			width: auto;
			height: auto;
			margin: 0;
			overflow: visible;
			clip: auto;
			background-color: var(--color-background);
		}

		/* 1.5px for the tile border, so labels and values share an edge. */
		.asg-list .asg thead tr {
			padding: var(--space-xs) calc(var(--row-pad-x) + 1.5px) var(--space-sm);
		}

		/* Chips stay beside the title while it has room, then take their own line. */
		.asg-list .name-main {
			flex-wrap: wrap;
		}

		.asg-list .name-main .asg-name {
			flex: 1 1 9rem;
		}

		.asg-list .name-main .toggles {
			flex-wrap: wrap;
			flex-shrink: 1;
			margin-left: 0;
		}
	}

	/* The class header no longer pins from here up. */
	@media (min-width: 1024px) {
		.asg-list .asg thead {
			top: var(--topbar-h, 0px);
		}
	}
</style>
