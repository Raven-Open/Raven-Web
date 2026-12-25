<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Select from '$lib/components/Select.svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { ApiError } from '$lib/api/client';
	import {
		assignmentPair,
		getAssignmentMatching,
		updateAssignmentMatch,
		withAssignmentLinked,
		withoutAssignmentPair,
		type AssignmentLinkDto,
		type AssignmentMatchingResponse,
		type AssignmentSuggestionDto,
		type SvAssignmentSummary
	} from '$lib/api/matching';
	import SuggestionsButton from '$lib/components/matching/SuggestionsButton.svelte';
	import { lastTab, rememberTab, type ClassTab } from '$lib/classes/lastTab';
	import { restoreScrollOnBack, saveClassTab } from '$lib/navigation/restore';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import {
		getCourseGrades,
		type CourseGradesResponse,
		type CourseListItem,
		type GradeTestSignal,
		type SvAssignment
	} from '$lib/api/studentvue';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { hasFlag } from '$lib/flags';
	import { voteTestItem } from '$lib/api/today';
	import { runDevManualAudit, type AnnouncementsResponse } from '$lib/api/classroom';
	import { announcementsKey } from '$lib/classroom/cache';
	import AnnouncementsPanel from '$lib/components/classroom/AnnouncementsPanel.svelte';
	import ContextualPrompt from '$lib/components/ContextualPrompt.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import ClassroomUnlinked from '$lib/components/classroom/ClassroomUnlinked.svelte';
	import ClassworkPanel from '$lib/components/classroom/ClassworkPanel.svelte';
	import FilterMenu from '$lib/components/FilterMenu.svelte';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import ShowGradesToggle from '$lib/components/ShowGradesToggle.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import GradesTable from '$lib/components/grades/GradesTable.svelte';
	import GradeTrend from '$lib/components/grades/GradeTrend.svelte';
	import { buildGradeTrend } from '$lib/components/grades/trend';
	import ClassInfoPanel from '$lib/components/grades/ClassInfoPanel.svelte';
	import { extractClassInfo } from '$lib/components/grades/classInfo';
	import TargetGradeSolver from '$lib/components/grades/TargetGradeSolver.svelte';
	import NumberFlow, { NumberFlowGroup } from '@number-flow/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, slide } from 'svelte/transition';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';
	import { GRADE_OPACITY_TIMING, GRADE_SPIN_TIMING, GRADE_TRANSFORM_TIMING } from '$lib/ui/numberFlow';
	import {
		crossedLetterBoundary,
		deltaText,
		gradeText,
		mergeEdit,
		mismatchNotice,
		officialDisplay,
		officialPercentOf,
		removeAddition,
		removeEdit,
		restoreAddition,
		splitGradePrecision,
		whatIfLabel,
		withEdit,
		type GradeFilter,
		type TryTarget
	} from '$lib/components/grades/helpers';
	import { isClassroomCourse } from '$lib/components/classroom/helpers';
	import {
		applyHypothetical,
		evaluateWhatIf,
		toCalcAssignment,
		type AddedRowPatch,
		type CalcAssignment,
		type HypotheticalAddition,
		type HypotheticalEdit
	} from '$lib/grades/calcs';
	import { classTitleTransitionName, resolveClassColorVar } from '$lib/styles/classColors';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { assignmentTitle, formatPercent } from '$lib/format';

	type Filter = GradeFilter;
	type TabId = ClassTab;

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
	/** Assignments-first grades layout, with Class info out of the page flow. */
	const redesigned = $derived(hasFlag('grades_redesign'));

	let data = $state<CourseGradesResponse | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let notFound = $state(false);
	let periodChoice = $state<string | null>(null);
	/** A grading-period switch in flight, or the note left when one failed (the old period stays shown). */
	let periodSwitching = $state(false);
	let periodError = $state<string | null>(null);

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
	let searchQuery = $state('');
	let categoryFilter = $state('all');
	let revealAll = $state(false);

	$effect(() => {
		if (!privacyStore.blurGrades) revealAll = false;
	});

	/** Assignment matching is an extra on top of grades and classwork; `null` hides all of it. */
	let matching = $state<AssignmentMatchingResponse | null>(null);
	/** Which paired Classroom class is showing, when there are several. */
	let gcPick = $state<string | null>(null);

	let devBusy = $state(false);
	let devStatus = $state('');

	// What-if (#27): edits to real assignments and added hypothetical ones, local to this page.
	/** The one global Hypothetical switch. Off shows the real grades; edits are kept for when it's turned back on. */
	let hypoOn = $state(false);
	let edits = $state<Record<string, HypotheticalEdit>>({});
	let additions = $state<HypotheticalAddition[]>([]);
	/** What the page calculates and shows: nothing is applied while the switch is off. */
	const activeEdits = $derived(hypoOn ? edits : {});
	const activeAdditions = $derived(hypoOn ? additions : []);
	let announcement = $state('');
	let nextAddedId = 1;
	/** Bumped when an edit moves the hypothetical grade into another letter. */
	let pulseKey = $state(0);
	/** Changes with the class and grading period, so an old Undo can't land on new grades. */
	let whatIfScope = 0;

	// ---- Loading ----

	let loadToken = 0;

	async function load(id: string, period: string | null) {
		const token = ++loadToken;
		// Read before the request: a reply that lands after an account switch isn't cached for the new student.
		const cacheEpoch = studentVueStore.cacheEpoch();
		const hadData = data !== null;
		loading = !hadData;
		loadError = null;
		notFound = false;
		periodError = null;
		periodSwitching = hadData && period !== null && period !== data?.active_period_gu;
		try {
			const res = await getCourseGrades(id, period);
			if (token !== loadToken) return;
			data = res;
			periodChoice = res.active_period_gu;
			const isDefaultPeriod =
				!period || res.periods.length === 0 || res.periods.some((p) => p.is_default && p.period_gu === res.active_period_gu);
			if (isDefaultPeriod) studentVueStore.cacheDetail(id, res, cacheEpoch);
		} catch (err) {
			if (token !== loadToken) return;
			if (await redirectIfUnauthorized(err)) return;
			// Keep cached data visible if a background refresh fails (DESIGN.md §8).
			if (hadData) {
				// The shown grades belong to the old period: put the selector back on it and say so.
				if (data && periodChoice !== data.active_period_gu) {
					periodChoice = data.active_period_gu;
					periodError = 'Couldn’t switch grading period. Showing the previous one.';
				} else {
					uiStore.showStaleToast("Couldn't refresh grades — showing saved copy.");
				}
				return;
			}
			data = null;
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else loadError = errorMessage(err, 'Could not load this class.');
		} finally {
			if (token === loadToken) {
				loading = false;
				periodSwitching = false;
			}
		}
	}

	$effect(() => {
		const id = courseId;
		if (!id) return;
		clearWhatIf();
		hypoOn = false;
		const initialTab = lastTab() ?? 'grades';
		tab = initialTab;
		filter = 'all';
		searchQuery = '';
		categoryFilter = 'all';
		revealAll = false;
		testSignalOverrides = {};
		const cached = studentVueStore.getCachedDetail(id);
		data = cached;
		if (cached) {
			periodChoice = cached.active_period_gu;
			loading = false;
		} else {
			periodChoice = null;
		}
		gcCourse = null;
		// Set with the tab (not left to the effect above): switching classes while already on
		// Classwork/Announcements doesn't change `tab`, so that effect would never re-run.
		classworkSeen = initialTab === 'classwork';
		announcementsSeen = initialTab === 'announcements';
		matching = null;
		gcPick = null;
		infoStripOpen = false;
		infoModalOpen = false;
		devStatus = '';
		untrack(() => void start(id));
	});

	/** `?tab=` deep link (e.g. from a Classes card's upcoming strip): switch, remember, then strip it. */
	$effect(() => {
		const param = page.url.searchParams.get('tab');
		if (param !== 'grades' && param !== 'classwork' && param !== 'announcements') return;
		if (!courseId) return;
		tab = param;
		if (param === 'classwork') classworkSeen = true;
		else if (param === 'announcements') announcementsSeen = true;
		rememberTab(param);
		saveClassTab(courseId, param);
		const url = new URL(page.url);
		url.searchParams.delete('tab');
		try {
			replaceState(url, page.state);
		} catch {
			// Router not ready yet; the stray param is harmless.
		}
	});

	/** Works out whether this is a Classroom-only class before asking for StudentVUE grades. */
	async function start(id: string) {
		// The cached course list is enough to tell a Classroom class from a StudentVUE one; the
		// layout refreshes it in the background. Only wait when this class isn't in it.
		const known = studentVueStore.hasCachedData && studentVueStore.courses.some((c) => c.id === id);
		if (!studentVueStore.loaded && !known) {
			if (!data) loading = true;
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
			// Falls back locally; the remembered Grades preference isn't overwritten.
			const saved = lastTab();
			tab = saved && saved !== 'grades' ? saved : 'classwork';
			if (tab === 'announcements') announcementsSeen = true;
			else classworkSeen = true;
			loading = false;
			loadError = null;
			notFound = false;
			return;
		}
		await load(id, null);
	}

	$effect(() => {
		if (!courseId || (!data && !gcCourse)) return;
		restoreScrollOnBack(page.url.pathname + page.url.search);
	});

	let lastSyncVersion = studentVueStore.syncVersion;
	$effect(() => {
		const ver = studentVueStore.syncVersion;
		if (ver !== lastSyncVersion) {
			lastSyncVersion = ver;
			if (!gcCourse && courseId) {
				untrack(() => void load(courseId, periodChoice));
			}
		}
	});

	function changePeriod(value: string) {
		periodChoice = value;
		categoryFilter = 'all';
		matching = null;
		clearWhatIf();
		void load(courseId, value);
	}

	// ---- Matching with Classroom ----

	const hasCourseLinks = $derived((svCourseRow?.linked_course_ids?.length ?? 0) > 0);
	/** `undefined` until it's known what to ask for. Classroom classes have no grading period. */
	const matchPeriod = $derived(gcCourse ? null : data ? periodChoice : undefined);

	let matchToken = 0;

	async function loadMatching(id: string, period: string | null) {
		const mine = ++matchToken;
		try {
			const res = await getAssignmentMatching(id, period);
			if (mine === matchToken) matching = res;
		} catch {
			// Stay quiet: grades and classwork never depend on matching.
		}
	}

	$effect(() => {
		const id = courseId;
		const period = matchPeriod;
		const linked = hasCourseLinks;
		void studentVueStore.syncVersion;
		untrack(() => {
			if (id && linked && period !== undefined) void loadMatching(id, period);
			else {
				++matchToken;
				matching = null;
			}
		});
	});

	/** Classroom classes paired with this StudentVUE class. */
	const linkedGcIds = $derived.by(() => {
		if (gcCourse) return [];
		const ids = new Set(svCourseRow?.linked_course_ids ?? []);
		for (const l of matching?.linked_courses ?? []) {
			if (l.sv_course_id === courseId) ids.add(l.gc_course_id);
		}
		return [...ids];
	});
	/** The Classroom class behind the Classwork and Announcements tabs, if any. */
	const classroomId = $derived(
		gcCourse ? courseId : gcPick && linkedGcIds.includes(gcPick) ? gcPick : (linkedGcIds[0] ?? null)
	);

	function classroomName(id: string): string {
		return (
			studentVueStore.courses.find((c) => c.id === id)?.name ??
			matching?.linked_courses.find((l) => l.gc_course_id === id)?.gc_course_name ??
			'Classroom class'
		);
	}

	const linkedScores = $derived.by(() => {
		const scores: Record<string, SvAssignmentSummary> = {};
		for (const l of matching?.links ?? []) {
			if (l.gc_course_id === classroomId && l.sv_summary) scores[l.gc_coursework_id] ??= l.sv_summary;
		}
		return scores;
	});
	const classworkSuggestions = $derived(
		matching?.suggestions.filter((s) => s.gc_course_id === classroomId) ?? []
	);
	/** Paired Classroom items per StudentVUE assignment id. */
	const classroomLinks = $derived.by(() => {
		const map = new Map<string, AssignmentLinkDto[]>();
		for (const l of matching?.links ?? []) {
			if (l.sv_course_id !== courseId) continue;
			map.set(l.sv_assignment_id, [...(map.get(l.sv_assignment_id) ?? []), l]);
		}
		return map;
	});

	function summaryFor(assignmentId: string): SvAssignmentSummary | null {
		const a = svById.get(assignmentId);
		if (!a) return null;
		const { name, due_date, score, points_earned, points_possible, percent, is_missing, is_late, is_excused } = a;
		return { name, due_date, score, points_earned, points_possible, percent, is_missing, is_late, is_excused };
	}

	/** Throws on failure so the suggestions list can show the error next to the pair. */
	async function resolveSuggestion(s: AssignmentSuggestionDto, action: 'confirm' | 'reject') {
		try {
			await updateAssignmentMatch({ action, ...assignmentPair(s) });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			throw new Error(errorMessage(err, 'Couldn’t save that. Try again.'));
		}
		if (!matching) return;
		++matchToken; // A response already on its way would bring the suggestion back.
		const summary = gcCourse ? null : summaryFor(s.sv_assignment_id);
		matching =
			action === 'confirm' ? withAssignmentLinked(matching, s, summary) : withoutAssignmentPair(matching, s);
		// A Classroom class has no grades loaded here, so the new link's score comes from the server.
		if (action === 'confirm' && gcCourse) void loadMatching(courseId, null);
	}

	// ---- Dev tools ----

	/** Runs one call and reports it in a line with its latency. */
	async function runDev(label: string, task: () => Promise<string>) {
		if (devBusy) return;
		devBusy = true;
		const id = courseId;
		devStatus = `${label}: running…`;
		const started = performance.now();
		const took = () => `${Math.round(performance.now() - started)} ms`;
		try {
			const result = await task();
			if (id === courseId) devStatus = `${label}: ${result} (${took()})`;
		} catch (err) {
			if (id === courseId) devStatus = `${label}: failed, ${errorMessage(err, 'unknown error')} (${took()})`;
			await redirectIfUnauthorized(err);
		} finally {
			devBusy = false;
		}
	}

	const runAssignmentMatch = () =>
		runDev('Assignment match', async () => {
			const id = courseId;
			const mine = ++matchToken;
			const res = await getAssignmentMatching(id, matchPeriod ?? null);
			if (mine === matchToken) matching = res;
			return `${res.linked_courses.length} linked classes, ${res.links.length} links, ${res.suggestions.length} suggestions`;
		});

	const runAudit = () =>
		runDev('Manual audit', async () => {
			const r = await runDevManualAudit();
			const detail = `version ${r.version_number ?? 'none'}, approved ${r.approved_version ?? 'none'}, ${r.deployments_seen} deployments, ${r.skipped_deployments.length} skipped`;
			return r.ok ? `ok, ${detail}` : `not ok, ${r.error ?? 'no error given'}, ${detail}`;
		});

	const syncSv = () => runDev('Sync SV', async () => `${await studentVueStore.sync()} classes`);

	// ---- Grades and what-if ----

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

	/** StudentVUE's grade, shown as the real grade. Never Raven's own fallback (#1). */
	const official = $derived(data ? officialDisplay(data) : { percent: null, mark: null });
	const whatIf = $derived(
		evaluateWhatIf({
			categories: calcCategories,
			assignments: baseAssignments,
			edits: activeEdits,
			additions: activeAdditions,
			options: calcOptions,
			// Only StudentVUE's own percent; a missing one reads as "can't check", never as agreement.
			officialPercent: data ? officialPercentOf(data) : null
		})
	);
	const currentAssignments = $derived(applyHypothetical(baseAssignments, activeEdits, activeAdditions));
	const addedIds = $derived(new Set(activeAdditions.map((a) => a.id)));
	const notice = $derived(mismatchNotice(whatIf.check, whatIf.uncertain));
	const canWhatIf = $derived((data?.assignments.length ?? 0) > 0 || (data?.categories.length ?? 0) > 0);
	/** Raven's own unrounded baseline percent & letter for Hypothetical mode (falls back to StudentVUE only if uncomputable). */
	const hypoRealPercent = $derived(
		whatIf.real.rawPercent ?? whatIf.real.percent ?? official.percent
	);
	const hypoRealLetter = $derived(whatIf.real.letter ?? official.mark);
	const hypoPercent = $derived(whatIf.hypothetical.rawPercent ?? whatIf.hypothetical.percent);
	const rawDelta = $derived(
		whatIf.changed && whatIf.hypothetical.rawPercent !== null && whatIf.real.rawPercent !== null
			? whatIf.hypothetical.rawPercent - whatIf.real.rawPercent
			: whatIf.delta
	);

	// One quiet pulse when an edit crosses a letter boundary (never for a reset or a reload).
	let lastLetter: string | null = null;
	$effect(() => {
		const letter = whatIf.hypothetical.letter;
		if (whatIf.changed && crossedLetterBoundary(lastLetter, letter)) pulseKey = untrack(() => pulseKey) + 1;
		lastLetter = letter;
	});

	function resultSentence(): string {
		if (!whatIf.changed) return 'Showing your StudentVUE grades.';
		// With blurring on, screen readers get grades only once revealed (DESIGN.md §9).
		if (privacyStore.blurGrades && !revealAll) return `${whatIfLabel(whatIf.uncertain)} updated.`;
		const h = whatIf.hypothetical;
		const pct = hypoOn ? hypoPercent : h.percent;
		if (pct === null) return 'No what-if grade yet.';
		const change = deltaText(hypoOn ? rawDelta : whatIf.delta, hypoOn ? 3 : 2);
		const gradeStr = hypoOn
			? splitGradePrecision(official.percent, pct, official.mark, h.letter, true).text
			: gradeText(pct, h.letter, 1);
		return `${whatIfLabel(whatIf.uncertain)} ${gradeStr}${change ? `, ${change}` : ''}.`;
	}

	function announceResult(prefix = '') {
		announcement = `${prefix} ${resultSentence()}`.trim();
	}

	/** Clears the what-if without Undo (class or grading period changed). */
	function clearWhatIf() {
		whatIfScope++;
		edits = {};
		additions = [];
	}

	function patchWhatIf(id: string, patch: HypotheticalEdit & AddedRowPatch) {
		const added = additions.find((a) => a.id === id);
		if (added) {
			const next: HypotheticalAddition = { ...added };
			if (patch.earned !== undefined) next.earned = patch.earned;
			if (patch.possible !== undefined) next.possible = patch.possible;
			if (patch.name !== undefined) next.name = patch.name;
			if (patch.categoryId !== undefined) next.categoryId = patch.categoryId;
			if (patch.isExtraCredit !== undefined) next.isExtraCredit = patch.isExtraCredit;
			additions = additions.map((a) => (a.id === id ? next : a));
			return;
		}
		const base = baseById.get(id);
		if (!base) return;
		edits = withEdit(edits, id, mergeEdit(base, edits[id], patch));
	}

	function nameOf(id: string): string {
		return assignmentTitle(additions.find((a) => a.id === id)?.name ?? baseById.get(id)?.name);
	}

	/** Removes an edit or an added assignment at once, with Undo (#10). */
	function removeWhatIf(id: string) {
		const scope = whatIfScope;
		const name = nameOf(id);
		const added = removeAddition(additions, id);
		if (added.removed) {
			const item = added.removed;
			additions = added.additions;
			announceResult(`Removed ${name}.`);
			uiStore.showToast({
				message: 'Removed.',
				undoLabel: 'Undo',
				onUndo: () => {
					if (scope !== whatIfScope) return;
					additions = restoreAddition(additions, item, added.index);
					announceResult(`Restored ${name}.`);
				}
			});
			return;
		}
		const edit = removeEdit(edits, id);
		if (!edit.removed) return;
		const saved = edit.removed;
		edits = edit.edits;
		announceResult(`Edit to ${name} removed.`);
		uiStore.showToast({
			message: 'Edit removed.',
			undoLabel: 'Undo',
			onUndo: () => {
				if (scope !== whatIfScope) return;
				edits = withEdit(edits, id, saved);
				announceResult(`Edit to ${name} restored.`);
			}
		});
	}

	function toggleHypo() {
		hypoOn = !hypoOn;
		announcement = hypoOn
			? whatIf.uncertain
				? 'Hypothetical mode on. Showing Raven’s estimate; StudentVUE’s calculation differs.'
				: 'Hypothetical mode on. Your real grades are not changed.'
			: 'Hypothetical mode off. Showing your StudentVUE grades.';
	}

	function addWhatIf(a: Omit<HypotheticalAddition, 'id'>): string {
		const id = `hypothetical-${nextAddedId++}`;
		additions = [...additions, { ...a, id }];
		announceResult(`Added ${a.name.trim() || "a hypothetical assignment"}.`);
		return id;
	}

	function tryTarget(t: TryTarget) {
		if (t.kind === 'existing') {
			patchWhatIf(t.id, { earned: t.earned, possible: t.possible, excused: false, missing: false });
			announceResult(`Tried ${nameOf(t.id)}.`);
		} else {
			addWhatIf({
				name: 'Hypothetical assignment',
				categoryId: t.categoryId,
				earned: t.earned,
				possible: t.possible,
				isExtraCredit: false
			});
		}
	}

	// ---- Tabs (arrow-key roving focus) ----

	function selectTab(id: TabId) {
		tab = id;
		saveClassTab(courseId, id);
		rememberTab(id);
	}

	function onTabKey(event: KeyboardEvent, index: number) {
		let next = index;
		if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
		else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = tabs.length - 1;
		else return;
		event.preventDefault();
		selectTab(tabs[next].id);
		document.getElementById(`tab-${tabs[next].id}`)?.focus();
	}

	const periodGroups = $derived.by(() => {
		const groups = new Map<string, NonNullable<typeof data>['periods']>();
		for (const p of data?.periods ?? []) {
			const key = p.group_name || '';
			groups.set(key, [...(groups.get(key) ?? []), p]);
		}
		return [...groups.entries()];
	});

	const cachedAnnouncements = $derived.by(() => {
		void classroomStore.syncVersion;
		if (!classroomId) return [];
		return classroomStore.cached<AnnouncementsResponse>(announcementsKey(classroomId))?.value?.announcements ?? [];
	});

	const classInfo = $derived(
		extractClassInfo({
			detail: data,
			course: gcCourse ?? svCourseRow,
			announcements: cachedAnnouncements
		})
	);

	// Redesigned: Class info opens from a quiet button, inline under the tabs or in a dialog on phones.
	const showClassInfo = $derived(redesigned && classInfo.hasAnyInfo);
	let infoStripOpen = $state(false);
	let infoModalOpen = $state(false);

	const hasUncategorized = $derived.by(() => {
		if (!data) return false;
		const declared = new Set(data.categories.map((c) => c.id));
		return currentAssignments.some((calc) => {
			const id = svById.get(calc.id)?.category_id || calc.categoryId;
			return !id || !declared.has(id);
		});
	});

	const categoryOptions = $derived([
		{ value: 'all', label: 'All categories' },
		...(data?.categories ?? []).map((c) => ({ value: c.id, label: c.name })),
		...(hasUncategorized ? [{ value: '__uncategorized__', label: 'Uncategorized' }] : [])
	]);

	$effect(() => {
		if (categoryFilter === 'all' || !data) return;
		if (!categoryOptions.some((o) => o.value === categoryFilter)) {
			categoryFilter = 'all';
		}
	});

	// ---- Test votes (optimistic) ----
	let testSignalOverrides = $state<Record<string, GradeTestSignal>>({});
	const mergedTestSignals = $derived({ ...(data?.test_signals ?? {}), ...testSignalOverrides });

	async function handleVoteTest(itemId: string, vote: -1 | 1) {
		const previous = mergedTestSignals[itemId];
		const base: GradeTestSignal = previous ?? {
			is_test: false,
			base_is_test: false,
			modal_mode: 'ask_is_test',
			user_vote: null,
			category_match: false
		};
		testSignalOverrides = { ...testSignalOverrides, [itemId]: { ...base, is_test: vote === 1, user_vote: vote } };
		try {
			await voteTestItem(itemId, vote);
			void todayStore.load(true);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			const next = { ...testSignalOverrides };
			if (previous) next[itemId] = previous;
			else delete next[itemId];
			testSignalOverrides = next;
			uiStore.showToast({ message: errorMessage(err, "Couldn't save your answer. Try again.") });
		}
	}

	// ---- Desktop top bar grade: shown once the class header scrolls under the top bar ----
	let heroEl = $state<HTMLElement | null>(null);
	let heroVisible = $state(true);
	let headSentinelEl = $state<HTMLElement | null>(null);
	let headStuck = $state(false);
	let unstuckHeadHeight = $state(0);
	let headSpacerH = $state(0);
	/** Measured height of the class header as it is now, for sticky offsets under it. */
	let classHeadH = $state(0);

	$effect(() => {
		const el = headSentinelEl;
		if (!el || !data || typeof window === 'undefined') {
			headStuck = false;
			headSpacerH = 0;
			return;
		}
		const desktop = window.matchMedia('(min-width: 1024px)');
		const topbar = Math.round(document.querySelector('.topbar')?.getBoundingClientRect().height || 48);
		let io: IntersectionObserver | null = null;

		const syncSentinel = () => {
			if (io) {
				io.disconnect();
				io = null;
			}
			if (desktop.matches) {
				headStuck = false;
				headSpacerH = 0;
				return;
			}
			io = new IntersectionObserver(
				([entry]) => {
					headStuck = !entry.isIntersecting && entry.boundingClientRect.top < topbar;
				},
				{ rootMargin: `-${topbar}px 0px 0px 0px` }
			);
			io.observe(el);
		};

		syncSentinel();
		desktop.addEventListener('change', syncSentinel);
		return () => {
			desktop.removeEventListener('change', syncSentinel);
			io?.disconnect();
		};
	});

	/** Keep total in-flow height (header + spacer) constant when `.class-head` shrinks on stick,
	 *  preventing mid-scroll layout jumps and sentinel flicker on short class pages. */
	$effect(() => {
		const el = heroEl;
		const stuck = headStuck;
		// Track controls that change unstuck height (Show grades) so the spacer stays exact.
		void privacyStore.blurGrades;
		void hypoOn;
		if (!el || !data || typeof window === 'undefined') {
			unstuckHeadHeight = 0;
			headSpacerH = 0;
			classHeadH = 0;
			return;
		}
		const measure = () => {
			const h = el.getBoundingClientRect().height;
			// Rounded down: a sticky row under the header overlaps it by a hair instead of leaving a gap.
			classHeadH = Math.floor(h);
			if (!stuck) {
				if (h > 0) unstuckHeadHeight = h;
				headSpacerH = 0;
			} else if (unstuckHeadHeight > 0) {
				headSpacerH = Math.max(0, Math.round(unstuckHeadHeight - h));
			}
		};
		measure();
		if (typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});

	/** The app's top bar is taller on desktop than `--topbar-h` says, so the redesigned sticky parts use its real height. */
	let topbarH = $state(0);
	$effect(() => {
		const el = document.querySelector('.topbar');
		if (!redesigned || !el || typeof ResizeObserver === 'undefined') {
			topbarH = 0;
			return;
		}
		const ro = new ResizeObserver(() => (topbarH = Math.floor(el.getBoundingClientRect().height)));
		ro.observe(el);
		return () => ro.disconnect();
	});

	$effect(() => {
		const el = heroEl;
		if (!el || tab !== 'grades' || !data || typeof window === 'undefined') {
			heroVisible = true;
			return;
		}
		const desktop = window.matchMedia('(min-width: 768px)');
		const topbar = Math.round(document.querySelector('.topbar')?.getBoundingClientRect().height || 60);
		let io: IntersectionObserver | null = null;

		const syncObserver = () => {
			if (io) {
				io.disconnect();
				io = null;
			}
			if (!desktop.matches) {
				heroVisible = true;
				return;
			}
			io = new IntersectionObserver(
				([entry]) => {
					heroVisible = entry.isIntersecting;
				},
				{ rootMargin: `-${topbar}px 0px 0px 0px` }
			);
			io.observe(el);
		};

		syncObserver();
		desktop.addEventListener('change', syncObserver);
		return () => {
			desktop.removeEventListener('change', syncObserver);
			io?.disconnect();
		};
	});

	$effect(() => {
		if (heroVisible || !data || tab !== 'grades') {
			uiStore.pinnedGrade = null;
			return;
		}
		const hypoChanged = hypoOn && whatIf.changed;
		const hypoTargetPct = hypoChanged ? hypoPercent : hypoRealPercent;
		const hypoTargetMark = hypoChanged ? whatIf.hypothetical.letter : hypoRealLetter;
		const parts = splitGradePrecision(official.percent, hypoTargetPct, official.mark, hypoTargetMark, hypoOn);
		const displayPct = hypoOn ? (hypoTargetPct ?? official.percent) : official.percent;
		const displayMark = hypoOn ? hypoTargetMark : official.mark;
		// Same rule as the class header: no chip when the edits net to no change.
		const delta = hypoChanged && rawDelta !== null && Math.abs(rawDelta) >= 0.0005 ? rawDelta : null;
		const hasPercent = parts.suffix.startsWith('%');
		uiStore.pinnedGrade = {
			letter: displayMark ?? '',
			percent: hasPercent ? `${parts.head}${parts.expanded ? parts.extra : ''}%` : '',
			percentValue: hasPercent && typeof displayPct === 'number' && Number.isFinite(displayPct) ? displayPct : null,
			hypoPrecision: hypoOn,
			uncertain: hypoOn && whatIf.uncertain,
			uncertainNotice: notice,
			delta: delta !== null ? deltaText(delta, 3) : null,
			deltaValue: delta,
			deltaSign: delta !== null && delta > 0.0005 ? 'up' : delta !== null && delta < -0.0005 ? 'down' : 'flat',
			hypothetical: hypoChanged,
			accent: resolveClassColorVar(courseId, data.class_name, privacyStore.classColors),
			revealed: revealAll
		};
	});

	onMount(() => () => {
		uiStore.pinnedGrade = null;
	});

	/** Same dated series, with the student's what-if edits applied; only when a dated assignment changed. */
	const hypoSeries = $derived.by(() => {
		if (!data || !hypoOn || Object.keys(activeEdits).length === 0) return null;
		const edited = data.assignments.map((a) => {
			const e = activeEdits[a.gradebook_id];
			if (!e) return a;
			const nextMissing = e.missing !== undefined ? e.missing : e.earned !== undefined ? false : a.is_missing;
			const nextEarned =
				e.earned !== undefined ? e.earned : e.missing === true ? null : a.points_earned;
			const nextScore =
				e.earned !== undefined
					? e.earned === null
						? null
						: String(e.earned)
					: e.missing === true
						? null
						: a.score;
			return {
				...a,
				score: nextScore,
				points_earned: nextEarned,
				points_possible: e.possible !== undefined ? e.possible : a.points_possible,
				is_excused: e.excused ?? a.is_excused,
				is_missing: nextMissing,
				penalty_pct: e.earned !== undefined || e.missing === true ? null : a.penalty_pct
			};
		});
		const series = buildGradeTrend({
			categories: data.categories,
			assignments: edited,
			isWeightingOn: data.is_weighting_on,
			percentageRoundingOn: calcOptions.roundingOn,
			percentageRoundingPlaces: calcOptions.roundingPlaces,
			uncertain: whatIf.uncertain
		});
		return series.points.length >= 2 ? series : null;
	});

	const trendSeries = $derived(
		data
			? buildGradeTrend({
					categories: data.categories,
					assignments: data.assignments,
					isWeightingOn: data.is_weighting_on,
					percentageRoundingOn: calcOptions.roundingOn,
					percentageRoundingPlaces: calcOptions.roundingPlaces,
					uncertain: whatIf.uncertain
				})
			: null
	);
	/** GradeTrend draws nothing under two points, so the redesigned rail shouldn't be kept open for it. */
	const hasTrend = $derived((trendSeries?.points.length ?? 0) >= 2);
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
				onclick={() => selectTab(t.id)}
				onkeydown={(e) => onTabKey(e, i)}
			>
				{t.label}
			</button>
		{/each}
	</div>
{/snippet}

<!-- Redesigned: Class info sits at the end of the tab row and opens just below it. -->
{#snippet tabsBar(accent: string)}
	<div class="tabs-bar">
		{@render tabList(accent)}
		{#if showClassInfo}
			<button
				type="button"
				class="info-btn"
				aria-expanded={infoStripOpen}
				aria-controls="class-info-strip"
				onclick={() => (infoStripOpen = !infoStripOpen)}
			>
				Class info
				<svg
					class="info-chevron"
					class:open={infoStripOpen}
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
	{#if showClassInfo && infoStripOpen}
		<section class="info-strip" aria-label="Class info" transition:slide={{ duration: flipDuration(200), easing: cubicOut }}>
			<div class="info-strip-inner">
				<ClassInfoPanel info={classInfo} id="class-info-strip" bare />
			</div>
		</section>
	{/if}
{/snippet}

<!-- Phones: the same details in a dialog, so assignments never move down. -->
{#snippet classInfoLink()}
	<button type="button" class="info-link" aria-haspopup="dialog" onclick={() => (infoModalOpen = true)}>
		Class info
	</button>
{/snippet}

{#snippet gradeTrend()}
	{#if data && trendSeries}
		<GradeTrend
			series={trendSeries}
			{courseId}
			className={data.class_name}
			categories={data.categories}
			assignments={data.assignments}
			isWeightingOn={data.is_weighting_on}
			{hypoSeries}
			percentageRoundingOn={data.percentage_rounding_on}
			percentageRoundingPlaces={data.percentage_rounding_places}
			{revealAll}
		/>
	{/if}
{/snippet}

{#snippet devBar()}
	{#if authStore.user?.is_dev === true && !uiStore.hideDevButtons}
		<div class="dev-tools">
			<div class="dev-row" role="group" aria-label="Dev tools">
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={runAssignmentMatch}>
					Run assignment match
				</button>
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={runAudit}>
					Manual audit
				</button>
				<button type="button" class="btn btn-dev btn-sm" disabled={devBusy} onclick={syncSv}>Sync SV</button>
			</div>
			<p class="dev-status" role="status">{devStatus}</p>
		</div>
	{/if}
{/snippet}

{#snippet classroomSwitch()}
	{#if linkedGcIds.length > 1}
		<div class="gc-switch-wrap">
			<Select
				class="gc-switch"
				ariaLabel="Classroom class"
				value={classroomId ?? ''}
				options={linkedGcIds.map((id) => ({ value: id, label: classroomName(id) }))}
				onchange={(v) => (gcPick = v)}
			/>
		</div>
	{/if}
{/snippet}

{#snippet unlinked(section: 'Classwork' | 'Announcements')}
	<ClassroomUnlinked
		{section}
		classroomUrl={svCourseRow?.google_classroom_url}
		hasClassroomCourses={studentVueStore.courses.some((c) => c.source === 'gc')}
	/>
{/snippet}

{#snippet classroomPanels()}
	<div role="tabpanel" id="panel-classwork" aria-labelledby="tab-classwork" hidden={tab !== 'classwork'} class="panel">
		{#if classworkSeen}
			{#if classroomId}
				{@render classroomSwitch()}
				{#if matching}
					<div class="suggest-slot">
						<SuggestionsButton
							context="gc"
							focusAfter="tab-classwork"
							suggestions={classworkSuggestions}
							onConfirm={(s) => resolveSuggestion(s, 'confirm')}
							onReject={(s) => resolveSuggestion(s, 'reject')}
						/>
					</div>
				{/if}
				{#key classroomId}
					<ClassworkPanel courseId={classroomId} {linkedScores} />
				{/key}
			{:else}
				{@render unlinked('Classwork')}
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
			{#if classroomId}
				{@render classroomSwitch()}
				{#key classroomId}
					<AnnouncementsPanel courseId={classroomId} />
				{/key}
			{:else}
				{@render unlinked('Announcements')}
			{/if}
		{/if}
	</div>
{/snippet}


{#if loading && !data && !gcCourse}
	<Skeleton variant="detail" count={6} label="Loading class" />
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
	{@const accent = resolveClassColorVar(gcCourse.id, gcCourse.name, privacyStore.classColors)}
	<div class="class-head" class:with-info={showClassInfo} style:--accent={accent}>
		<div class="title-block">
			<div class="title-line">
				<span class="title-dot" aria-hidden="true"></span>
				<h1 class="type-headline" style="view-transition-name: {classTitleTransitionName(gcCourse.id)}">
					{gcCourse.name}
				</h1>
			</div>
		</div>
		{#if showClassInfo}{@render classInfoLink()}{/if}
	</div>

	{#if !redesigned}<ClassInfoPanel info={classInfo} />{/if}

	{@render devBar()}
	{#if redesigned}{@render tabsBar(accent)}{:else}{@render tabList(accent)}{/if}
	{@render classroomPanels()}
{:else if data}
	{@const accent = resolveClassColorVar(courseId, data.class_name, privacyStore.classColors)}
	{@const hypoChanged = hypoOn && whatIf.changed && hypoPercent !== null}
	{@const heroTargetPct = hypoOn ? (hypoChanged ? hypoPercent : hypoRealPercent) : official.percent}
	{@const heroTargetMark = hypoOn ? (hypoChanged ? whatIf.hypothetical.letter : hypoRealLetter) : official.mark}
	{@const heroLetter = (heroTargetMark ?? '').trim()}
	{@const heroParts = splitGradePrecision(
		official.percent,
		hypoChanged ? hypoPercent : hypoRealPercent,
		official.mark,
		hypoChanged ? whatIf.hypothetical.letter : hypoRealLetter,
		hypoOn
	)}
	{@const headSign =
		rawDelta === null || Math.abs(rawDelta) < 0.0005 ? 'flat' : rawDelta > 0 ? 'up' : 'down'}
	{@const headDelta = hypoOn && whatIf.changed && headSign !== 'flat' ? deltaText(rawDelta, 3) : null}
	<!-- Class header: name, the authoritative StudentVUE grade, and the live what-if change. -->
	<div bind:this={headSentinelEl} class="head-sentinel" aria-hidden="true"></div>
	<div
		bind:this={heroEl}
		class="class-head"
		class:stuck={headStuck}
		class:hypo-active={whatIf.changed}
		style:--accent={accent}
	>
		<div class="title-block">
			<div class="title-line">
				<span class="title-dot" aria-hidden="true"></span>
				<h1 class="type-headline" style="view-transition-name: {classTitleTransitionName(courseId)}">
					{data.class_name}
				</h1>
			</div>
		</div>

		<div class="overall-block">
			<div class="overall-inline">
				{#key pulseKey}
					<span class="head-pulse" class:run={pulseKey > 0} aria-hidden="true"></span>
				{/key}
				{#if hypoOn && whatIf.uncertain && notice}
					<span class="hypo-warn" transition:fade={{ duration: fadeDuration(180) }}>
						<InfoTip variant="warn" text={notice} label="Why Raven's calculation differs" />
					</span>
				{/if}
				<NumberFlowGroup>
					<GradeValue
						value={heroParts.text}
						ariaLabel="Reveal grade"
						class="overall-val tabular-nums"
						revealedOverride={revealAll}
					>
						{#if typeof heroTargetPct === 'number' && Number.isFinite(heroTargetPct)}
							<NumberFlow
								value={heroTargetPct / 100}
								format={{
									style: 'percent',
									minimumFractionDigits: hypoOn ? 3 : 0,
									maximumFractionDigits: hypoOn ? 3 : 2
								}}
								suffix={heroLetter ? ` ${heroLetter}` : ''}
								spinTiming={GRADE_SPIN_TIMING}
								transformTiming={GRADE_TRANSFORM_TIMING}
								opacityTiming={GRADE_OPACITY_TIMING}
							/>
						{:else}
							{heroParts.text}
						{/if}
					</GradeValue>
					{#if headDelta}
						<span
							class="head-delta tabular-nums {headSign}"
							transition:fade={{ duration: fadeDuration(180) }}
						>
							<GradeValue value={headDelta} ariaLabel="Reveal what-if change" revealedOverride={revealAll}>
								{#if rawDelta !== null && Number.isFinite(rawDelta)}
									{#key headSign}
										<NumberFlow
											value={rawDelta / 100}
											format={{
												style: 'percent',
												signDisplay: 'exceptZero',
												maximumFractionDigits: 3
											}}
											spinTiming={GRADE_SPIN_TIMING}
											transformTiming={GRADE_TRANSFORM_TIMING}
											opacityTiming={GRADE_OPACITY_TIMING}
										/>
									{/key}
								{:else}
									{headDelta}
								{/if}
							</GradeValue>
						</span>
					{/if}
				</NumberFlowGroup>
			</div>
			{#if privacyStore.blurGrades || showClassInfo}
				<div class="head-actions" class:phone-only={!privacyStore.blurGrades}>
					{#if privacyStore.blurGrades}<ShowGradesToggle bind:revealed={revealAll} size="sm" />{/if}
					{#if showClassInfo}{@render classInfoLink()}{/if}
				</div>
			{/if}
		</div>
	</div>
	<div
		class="head-spacer"
		aria-hidden="true"
		style:height={headStuck && headSpacerH > 0 ? `${headSpacerH}px` : undefined}
	></div>

	{#if !redesigned}<ClassInfoPanel info={classInfo} />{/if}

	{@render devBar()}
	{#if redesigned}{@render tabsBar(accent)}{:else}{@render tabList(accent)}{/if}

	{@render classroomPanels()}

	<div
		role="tabpanel"
		id="panel-grades"
		aria-labelledby="tab-grades"
		hidden={tab !== 'grades'}
		class="panel stack"
		class:grades-v2={redesigned}
		style:--accent={accent}
		style:--topbar-h={topbarH > 0 ? `${topbarH}px` : undefined}
		style:--class-head-h={redesigned && classHeadH > 0 ? `${classHeadH}px` : undefined}
	>
		<!-- Classroom offer beside missing work (#46); desktop only, and only while Classroom isn't connected. -->
		<ContextualPrompt
			only="classroom"
			facts={{
				mingaConnected: null,
				flextime: null,
				classroomConnected: classroomStore.connected ? true : classroomStore.notConnected ? false : null,
				studentVueClasses: studentVueStore.courses.filter((c) => c.source === 'sv').length,
				missingCount: data.assignments.filter((a) => a.is_missing).length
			}}
		/>

		{#if !redesigned}{@render gradeTrend()}{/if}

		<GradesTable
			{data}
			{whatIf}
			edits={activeEdits}
			additions={activeAdditions}
			{hypoOn}
			{filter}
			{courseId}
			{searchQuery}
			{categoryFilter}
			{revealAll}
			testSignals={mergedTestSignals}
			onVoteTest={handleVoteTest}
			onClearFilters={() => {
				filter = 'all';
				searchQuery = '';
				categoryFilter = 'all';
			}}
			{classroomLinks}
			onPatch={patchWhatIf}
			onRemove={removeWhatIf}
			onAdd={addWhatIf}
			onCommit={() => announceResult()}
			{redesigned}
			trend={redesigned && hasTrend ? gradeTrend : undefined}
		>
			{#snippet between()}
				{#if data}
					<!-- Grading period, filter and suggestions. -->
					<div class="grades-toolbar">
						{#if data.periods.length > 1}
							<Select
								id="period"
								ariaLabel="Grading period"
								class="period-select"
								value={periodChoice ?? data.active_period_gu}
								groups={periodGroups.map(([group, periods]) => ({
									label: group && periodGroups.length > 1 ? group : '',
									options: periods.map((p) => ({ value: p.period_gu, label: p.name }))
								}))}
								disabled={loading || periodSwitching}
								onchange={(v) => changePeriod(v)}
							/>
							{#if periodSwitching}
								<span class="type-body-sm muted" role="status">Loading grading period…</span>
							{:else if periodError}
								<span class="type-body-sm" style="color: var(--color-error)" role="alert">{periodError}</span>
							{/if}
						{/if}

						<input
							type="search"
							class="input search-input"
							placeholder="Search assignments"
							aria-label="Search assignments"
							bind:value={searchQuery}
						/>

						<FilterMenu
							label="Filter assignments"
							search={{
								value: searchQuery,
								placeholder: 'Search assignments',
								label: 'Search',
								mobileOnly: true,
								onInput: (v) => (searchQuery = v)
							}}
							sections={[
								{ group: 'Status', options: filters, value: filter, onSelect: (v) => (filter = v as Filter) },
								...(categoryOptions.length > 2
									? [{ group: 'Category', options: categoryOptions, value: categoryFilter, onSelect: (v: string) => (categoryFilter = v) }]
									: [])
							]}
						/>

						{#if matching}
							<SuggestionsButton
								focusAfter="asg-h"
								suggestions={matching.suggestions}
								onConfirm={(s) => resolveSuggestion(s, 'confirm')}
								onReject={(s) => resolveSuggestion(s, 'reject')}
							/>
						{/if}

						{#if canWhatIf}
							<div class="hypo-switch-wrap">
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
				{/if}

				{#if canWhatIf && hypoOn}
					<div class="hypo-tools" transition:slide={{ duration: flipDuration(340), easing: cubicOut }}>
						<TargetGradeSolver
							categories={calcCategories}
							assignments={currentAssignments}
							options={calcOptions}
							check={whatIf.check}
							{addedIds}
							onTry={tryTarget}
						/>
					</div>
				{/if}
			{/snippet}
		</GradesTable>
	</div>
{/if}

{#if showClassInfo && infoModalOpen}
	<Modal
		title="Class info"
		subtitle={gcCourse?.name ?? data?.class_name}
		width="narrow"
		onClose={() => (infoModalOpen = false)}
	>
		<ClassInfoPanel info={classInfo} id="class-info-dialog" bare />
	</Modal>
{/if}

<style>
	.head-sentinel {
		height: 1px;
		margin-top: calc(var(--space-md) * -1);
		margin-bottom: calc(var(--space-md) - 1px);
		pointer-events: none;
	}

	/* Phones and tablets: the title and live grade pin under the top bar, shrinking once stuck so
	   what-if edits stay visible without eating the viewport. */
	.class-head {
		position: sticky;
		top: var(--topbar-h);
		z-index: 15;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: var(--space-xs);
		margin: calc(var(--space-md) * -1) calc(var(--space-md) * -1) var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		background-color: var(--color-background);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.class-head.stuck {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 10px var(--space-md);
	}

	.class-head.hypo-active {
		border-bottom-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-outline-variant));
	}

	.title-block {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1 1 auto;
		min-width: 0;
	}

	.title-line {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.title-line h1 {
		min-width: 0;
		font-size: 17px;
		line-height: 22px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.title-dot {
		width: 9px;
		height: 9px;
		border-radius: var(--radius-full);
		background-color: var(--accent);
		flex-shrink: 0;
	}

	.dev-tools {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		margin-bottom: var(--space-sm);
	}

	.overall-inline {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex-shrink: 0;
	}

	.hypo-warn {
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.head-pulse {
		position: absolute;
		inset: -4px -8px;
		border-radius: var(--radius-sm);
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		opacity: 0;
		pointer-events: none;
	}

	.head-pulse.run {
		animation: head-boundary-pulse var(--duration-enter) var(--ease-state) 1;
	}

	@keyframes head-boundary-pulse {
		0% {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.head-pulse.run {
			animation: none;
		}
	}

	.overall-inline :global(.overall-val) {
		font-family: var(--font-display);
		font-size: 17px;
		font-weight: 700;
		line-height: 22px;
		letter-spacing: -0.2px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.overall-block {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-xs) var(--space-sm);
		flex-shrink: 0;
	}

	.class-head.stuck .overall-block {
		flex-wrap: nowrap;
		justify-content: flex-end;
	}

	.head-actions {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
	}

	.class-head.stuck .head-actions {
		display: none;
	}

	.head-spacer {
		height: 0;
		pointer-events: none;
	}

	@media (min-width: 640px) {
		.class-head {
			flex-direction: row;
			align-items: baseline;
			justify-content: space-between;
			gap: var(--space-sm) var(--space-md);
		}

		.overall-block {
			justify-content: flex-end;
			gap: var(--space-sm);
		}
	}

	.hypo-tools {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.head-delta {
		padding: 0 var(--space-xs);
		font-size: 13px;
		font-weight: 600;
		color: var(--color-primary);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		border-radius: var(--radius-full);
	}

	.head-delta.up {
		color: var(--color-delta-up);
		background-color: var(--color-delta-up-bg);
	}

	.head-delta.down {
		color: var(--color-delta-down);
		background-color: var(--color-delta-down-bg);
	}

	@media (min-width: 768px) {
		.overall-inline :global(.overall-val) {
			font-size: 22px;
			line-height: 28px;
		}
	}

	@media (min-width: 1024px) {
		.head-sentinel,
		.head-spacer {
			display: none;
		}

		.class-head {
			position: static;
			flex-direction: row;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-sm) var(--space-md);
			margin: 0 0 var(--space-md);
			padding: 0;
			background-color: transparent;
			border-bottom: none;
		}

		.title-line {
			align-items: flex-start;
		}

		.title-line h1 {
			font-size: 24px;
			line-height: 32px;
			white-space: normal;
			overflow: visible;
			overflow-wrap: anywhere;
			text-wrap: balance;
		}

		.title-dot {
			width: 10px;
			height: 10px;
			margin-top: 11px;
		}

		.overall-inline :global(.overall-val) {
			font-size: 24px;
			line-height: 32px;
		}
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.tablist {
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
		gap: var(--space-lg);
		/* Hairline is an inset shadow so the active underline and focus ring sit
		   fully inside the scroll box and are never clipped. */
		box-shadow: inset 0 -1px 0 var(--color-outline-variant);
		padding: 4px 4px 0;
		margin: -4px -4px var(--space-md);
	}

	.tab {
		min-height: 44px;
		min-width: 0;
		padding: 0 2px var(--space-sm);
		border: none;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
		text-align: center;
	}

	@media (hover: hover) and (pointer: fine) {
		.tab:hover {
			color: var(--color-on-surface);
		}
	}

	.tab:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.tab[aria-selected='true'] {
		color: var(--color-on-surface);
		border-bottom-color: var(--accent, var(--color-primary));
	}

	.panel[hidden] {
		display: none;
	}

	/* ---- Redesigned Class info (`grades_redesign`) ---- */

	/* The hairline runs under the button too, so it moves from the tab list to the bar. */
	.tabs-bar {
		display: flex;
		align-items: stretch;
		gap: var(--space-md);
		margin: -4px -4px var(--space-md);
		padding-right: 4px;
		box-shadow: inset 0 -1px 0 var(--color-outline-variant);
	}

	.tabs-bar .tablist {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		box-shadow: none;
	}

	.info-btn {
		display: none;
	}

	.info-btn,
	.info-link {
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
		min-height: 44px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
	}

	.info-link {
		display: inline-flex;
		/* A full touch target that adds no height to the header line. */
		margin-block: -11px;
	}

	.head-actions .info-link:not(:first-child) {
		margin-left: var(--space-compact);
	}

	.info-btn:focus-visible,
	.info-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.info-btn:hover,
		.info-link:hover {
			color: var(--color-on-surface);
		}
	}

	.info-chevron {
		flex-shrink: 0;
		transition: transform var(--duration-state) var(--ease-state);
	}

	.info-chevron.open {
		transform: rotate(180deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.info-chevron {
			transition: none;
		}
	}

	.info-strip {
		display: none;
	}

	.info-strip-inner {
		margin-bottom: var(--space-md);
		padding-bottom: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	@media (max-width: 639px) {
		/* Classroom-only classes have no grade line, so the link shares the title's. */
		.class-head.with-info:not(:has(.overall-block)) {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-compact);
		}
	}

	@media (min-width: 640px) {
		.info-btn {
			display: inline-flex;
		}

		.info-strip {
			display: block;
		}

		.info-link,
		.head-actions.phone-only {
			display: none;
		}
	}

	.gc-switch-wrap {
		max-width: 360px;
		margin-bottom: var(--space-md);
	}

	.suggest-slot:has(:global(.suggest-btn)) {
		margin-bottom: var(--space-md);
	}

	.grades-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.hypo-switch-wrap {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 44px;
		margin-left: auto;
	}

	.switch-label {
		font-size: 14px;
		font-weight: 600;
		color: var(--color-on-surface);
		cursor: pointer;
	}

	.search-input {
		flex: 1 1 12rem;
		min-width: 0;
		max-width: 20rem;
	}

	.grades-toolbar :global(.period-select) {
		width: auto;
		max-width: 13rem;
		--select-height: 44px;
		min-height: 44px;
		font-size: 13px;
	}

	@media (max-width: 639px) {
		.search-input {
			display: none;
		}

		.grades-toolbar :global(.period-select) {
			font-size: 16px;
		}

		/* Redesigned phone toolbar: compact enough for one row on 390px, and left-anchored if it wraps. */
		.grades-v2 .grades-toolbar :global(.period-select) {
			max-width: 9.5rem;
		}

		.grades-v2 .hypo-switch-wrap {
			margin-left: 0;
		}
	}
</style>
