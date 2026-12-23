<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
	import {
		assignmentPair,
		getAssignmentMatching,
		updateAssignmentMatch,
		withAssignmentLinked,
		withoutAssignmentPair,
		type AssignmentLinkDto,
		type AssignmentMatchingResponse,
		type AssignmentSuggestionDto
	} from '$lib/api/matching';
	import LinkedScoreBadge from '$lib/components/matching/LinkedScoreBadge.svelte';
	import ManualAssignmentLink from '$lib/components/matching/ManualAssignmentLink.svelte';
	import SuggestionsButton from '$lib/components/matching/SuggestionsButton.svelte';
	import { assignmentPairKey, pointsLabel, rankAssignmentCandidates } from '$lib/components/matching/helpers';
	import {
		deletePartial,
		getAssignment,
		savePartial,
		type AssignmentResponse,
		type PartialDto
	} from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { itemTitleTransitionName, resolveClassColorVar } from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { hasFlag } from '$lib/flags';
	import { assignmentKey } from '$lib/classroom/cache';
	import MaterialsList from '$lib/components/classroom/MaterialsList.svelte';
	import ScratchSpace from '$lib/components/classroom/ScratchSpace.svelte';
	import {
		checkLinks,
		isClassroomCourse,
		isOverdue,
		isoToLocalInput,
		localInputToIso,
		MAX_LINKS,
		normalizeDescription,
		safeHttpUrl,
		submissionInfo
	} from '$lib/components/classroom/helpers';
	import { assignmentTitle, formatDate, formatDateTime, formatPoints } from '$lib/format';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { clearDraft, readDraft, saveDraft } from '$lib/navigation/restore';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';

	interface LinkRow {
		key: number;
		title: string;
		url: string;
	}

	const courseId = $derived(page.params.id ?? '');
	const workId = $derived(page.params.workId ?? '');

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let notFound = $state(false);
	let notLinked = $state(false);
	let data = $state<AssignmentResponse | null>(null);
	let partial = $state<PartialDto | null>(null);
	/** StudentVUE matching; `null` (not paired, or it failed) just hides that part of the page. */
	let matching = $state<AssignmentMatchingResponse | null>(null);
	let unlinkingKey = $state<string | null>(null);
	let unlinkError = $state<string | null>(null);
	let matchStatus = $state('');

	// Edit mode, opened by the pencil.
	let editing = $state(false);
	let titleDraft = $state('');
	let descDraft = $state('');
	let rows = $state<LinkRow[]>([]);
	let dueDraft = $state('');
	let shared = $state(true);
	let nextKey = 1;
	let saving = $state(false);
	let formError = $state<string | null>(null);
	let linkErrors = $state<(string | null)[]>([]);
	let status = $state('');

	const assignment = $derived(data?.assignment ?? null);
	const originalDescription = $derived(assignment?.description ?? null);
	// What the page shows is Classroom's assignment with the student's changes laid over it.
	const title = $derived(partial?.title_override || assignment?.title || '');
	const description = $derived(partial?.description || originalDescription || '');
	const effectiveDue = $derived(partial?.due_at_override ?? assignment?.due_at ?? null);
	const sub = $derived(submissionInfo(assignment?.submission_state));
	const overdue = $derived(isOverdue(effectiveDue, assignment?.submission_state));
	const classroomLink = $derived(safeHttpUrl(assignment?.alternate_link));
	const materials = $derived([
		...(assignment?.materials ?? []),
		...(partial?.added_links ?? []).map((l) => ({ title: l.title, url: l.url, material_type: 'link' }))
	]);

	/** The class this sits under: a paired Classroom class lives on its StudentVUE class's page. */
	const home = $derived.by(() => {
		const courses = studentVueStore.courses;
		const row = courses.find((c) => c.id === courseId);
		const paired =
			row?.source === 'gc'
				? courses.find((c) => c.source === 'sv' && row.linked_course_ids?.includes(c.id))
				: undefined;
		return paired ?? row ?? null;
	});
	const meta = $derived(
		[
			home?.name,
			home?.teacher,
			effectiveDue ? `Due ${formatDateTime(effectiveDue)}` : 'No due date',
			assignment && assignment.max_points !== null ? `${formatPoints(assignment.max_points)} pts` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	let token = 0;

	/** Unsaved edits survive Back, resize, rotation and app resume until Cancel or a confirmed Save. */
	interface AssignmentDraft {
		title: string;
		due: string;
		description: string;
		links: { title: string; url: string }[];
		shared: boolean;
	}
	const draftKeyFor = (course: string, work: string) => `assignment-draft:${course}/${work}`;
	/** The assignment whose draft was last looked for, so it's restored once per load. */
	let draftChecked = '';

	async function load(course: string, work: string) {
		const mine = ++token;
		loading = true;
		loadError = null;
		notFound = false;
		notLinked = false;
		data = null;
		partial = null;
		editing = false;
		draftChecked = '';
		status = '';
		++matchToken;
		matching = null;
		unlinkingKey = null;
		unlinkError = null;
		matchStatus = '';
		try {
			// The cached course list is enough; the layout refreshes it in the background.
			const known =
				studentVueStore.hasCachedData && studentVueStore.courses.some((c) => c.id === course);
			if (!studentVueStore.loaded && !known) {
				try {
					await studentVueStore.refresh();
				} catch (err) {
					if (await redirectIfUnauthorized(err)) return;
				}
				if (mine !== token) return;
			}
			const row = studentVueStore.courses.find((c) => c.id === course) ?? null;
			if (!row || !isClassroomCourse(row)) {
				if (row) notLinked = true;
				else notFound = true;
				return;
			}
			// Not awaited: the assignment never waits on matching.
			if ((row.linked_course_ids?.length ?? 0) > 0) void loadMatching(course);
			const key = assignmentKey(course, work);
			const cached = classroomStore.cached<AssignmentResponse>(key);
			if (cached) {
				data = cached.value;
				partial = cached.value.partial;
				if (cached.stale) void revalidate(course, work);
				return;
			}
			const res = await classroomStore.fetch(key, () => getAssignment(course, work));
			if (mine !== token) return;
			data = res;
			partial = res.partial;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else loadError = errorMessage(err, 'Could not load this assignment.');
		} finally {
			if (mine === token) loading = false;
		}
	}

	/** Reads the assignment again behind what's showing. A failure leaves it as it is. */
	async function revalidate(course: string, work: string) {
		const mine = token;
		try {
			const res = await classroomStore.fetch(assignmentKey(course, work), () => getAssignment(course, work));
			// Not while editing: the form was filled from what's showing.
			if (mine !== token || editing || saving) return;
			data = res;
			partial = res.partial;
		} catch (err) {
			if (mine === token) await redirectIfUnauthorized(err);
		}
	}

	// iOS/iPadOS ignore interactive-widget, so lift the sticky Save bar above the keyboard ourselves.
	$effect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const root = document.documentElement;
		const update = () => {
			const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
			root.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`);
		};
		update();
		vv.addEventListener('resize', update);
		vv.addEventListener('scroll', update);
		return () => {
			vv.removeEventListener('resize', update);
			vv.removeEventListener('scroll', update);
			root.style.removeProperty('--keyboard-inset');
		};
	});

	$effect(() => {
		const c = courseId;
		const w = workId;
		if (!c || !w) return;
		// Only a different assignment reloads the page, not a refreshed course list.
		untrack(() => void load(c, w));
	});

	let lastSyncVersion = classroomStore.syncVersion;
	$effect(() => {
		const ver = classroomStore.syncVersion;
		if (ver !== lastSyncVersion) {
			lastSyncVersion = ver;
			untrack(() => {
				if (data) void revalidate(courseId, workId);
			});
		}
	});

	// ---- StudentVUE match ----

	let matchToken = 0;

	async function loadMatching(course: string) {
		const mine = ++matchToken;
		try {
			const res = await getAssignmentMatching(course);
			if (mine === matchToken) matching = res;
		} catch {
			// Stay quiet: the assignment works without it.
		}
	}

	const isThisWork = (p: { gc_course_id: string; gc_coursework_id: string }) =>
		p.gc_course_id === courseId && p.gc_coursework_id === workId;
	const workLinks = $derived(matching?.links.filter(isThisWork) ?? []);
	const workSuggestions = $derived(workLinks.length > 0 ? [] : (matching?.suggestions.filter(isThisWork) ?? []));
	/** StudentVUE assignments not yet linked to anything, offered for linking by hand. */
	const candidates = $derived.by(() => {
		if (!matching || matching.linked_courses.length === 0) return [];
		const taken = new Set(matching.links.map((l) => JSON.stringify([l.sv_course_id, l.sv_assignment_id])));
		const list = (matching.sv_candidates ?? []).flatMap((c) => {
			const id = JSON.stringify([c.sv_course_id, c.sv_assignment_id]);
			if (taken.has(id)) return [];
			const details = [pointsLabel(c.points_possible), c.due_date ? `Due ${formatDate(c.due_date)}` : '']
				.filter(Boolean)
				.join(' · ');
			return [{ id, label: assignmentTitle(c.name), meta: details }];
		});
		return rankAssignmentCandidates(workId, list, matching);
	});
	const hasGradeCard = $derived(workLinks.length > 0 || workSuggestions.length > 0 || candidates.length > 0);

	async function focusMatch() {
		await tick();
		(document.getElementById('sv-grade-h') ?? document.getElementById('work-h'))?.focus();
	}

	/** Throws on failure so the suggestions list can show the error next to the pair. */
	async function resolveSuggestion(s: AssignmentSuggestionDto, action: 'confirm' | 'reject') {
		const course = courseId;
		try {
			await updateAssignmentMatch({ action, ...assignmentPair(s) });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			throw new Error(errorMessage(err, 'Couldn’t save that. Try again.'));
		}
		if (!matching || course !== courseId) return;
		matching =
			action === 'confirm' ? withAssignmentLinked(matching, s, null) : withoutAssignmentPair(matching, s);
		// Fetches the new link's score, or the candidates left after a rejection.
		await loadMatching(course);
	}

	async function linkManually(candidateId: string) {
		const course = courseId;
		const work = workId;
		const [sv_course_id, sv_assignment_id] = JSON.parse(candidateId) as [string, string];
		const pair = { sv_course_id, sv_assignment_id, gc_course_id: course, gc_coursework_id: work };
		try {
			await updateAssignmentMatch({ action: 'confirm', ...pair });
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			throw new Error(errorMessage(err, 'Couldn’t link that. Try again.'));
		}
		if (!matching || course !== courseId || work !== workId) return;
		matching = withAssignmentLinked(matching, pair, null);
		matchStatus = 'Linked to StudentVUE.';
		await focusMatch();
		await loadMatching(course);
	}

	async function unlink(link: AssignmentLinkDto) {
		if (unlinkingKey !== null) return;
		const course = courseId;
		unlinkingKey = assignmentPairKey(link);
		unlinkError = null;
		matchStatus = '';
		try {
			await updateAssignmentMatch({ action: 'unlink', ...assignmentPair(link) });
			if (!matching || course !== courseId) return;
			matching = withoutAssignmentPair(matching, link);
			matchStatus = 'Unlinked from StudentVUE.';
			await loadMatching(course);
			await focusMatch();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			unlinkError = errorMessage(err, 'Couldn’t unlink that. Try again.');
		} finally {
			unlinkingKey = null;
		}
	}

	// ---- Editing ----

	function fillForm(from: PartialDto | null) {
		if (!assignment) return;
		titleDraft = from?.title_override || assignment.title;
		descDraft = from?.description || originalDescription || '';
		rows = (from?.added_links ?? []).map((l) => ({ key: nextKey++, title: l.title, url: l.url }));
		dueDraft = isoToLocalInput(from?.due_at_override ?? assignment.due_at);
		linkErrors = [];
		formError = null;
	}

	async function startEdit() {
		if (saving) return;
		fillForm(partial);
		shared = partial?.shared ?? true;
		status = '';
		editing = true;
		await tick();
		document.getElementById('edit-title')?.focus();
	}

	async function stopEdit() {
		editing = false;
		await tick();
		document.getElementById('edit-open')?.focus();
	}

	/** Cancel throws the draft away; a Save keeps it until the server confirms. */
	async function cancelEdit() {
		clearDraft(draftKeyFor(courseId, workId));
		await stopEdit();
	}

	function onKeydown(event: KeyboardEvent) {
		if (editing && !saving && event.key === 'Escape' && !event.defaultPrevented) void cancelEdit();
	}

	// Puts an unsaved draft back once the assignment is on screen.
	$effect(() => {
		if (loading || !assignment) return;
		const key = draftKeyFor(courseId, workId);
		if (draftChecked === key) return;
		draftChecked = key;
		untrack(() => {
			const draft = readDraft<AssignmentDraft>(key);
			if (!draft || typeof draft.title !== 'string') return;
			titleDraft = draft.title;
			dueDraft = typeof draft.due === 'string' ? draft.due : '';
			descDraft = typeof draft.description === 'string' ? draft.description : '';
			rows = (Array.isArray(draft.links) ? draft.links : []).map((l) => ({
				key: nextKey++,
				title: String(l?.title ?? ''),
				url: String(l?.url ?? '')
			}));
			shared = draft.shared !== false;
			linkErrors = [];
			formError = null;
			editing = true;
		});
	});

	// Keeps the draft current while the form is open.
	$effect(() => {
		if (!editing || saving) return;
		const draft: AssignmentDraft = {
			title: titleDraft,
			due: dueDraft,
			description: descDraft,
			links: rows.map((r) => ({ title: r.title, url: r.url })),
			shared
		};
		saveDraft(draftKeyFor(courseId, workId), draft);
	});

	async function addRow() {
		if (rows.length >= MAX_LINKS) return;
		const key = nextKey++;
		rows = [...rows, { key, title: '', url: '' }];
		linkErrors = [];
		await tick();
		document.getElementById(`link-title-${key}`)?.focus();
	}

	async function removeRow(key: number) {
		rows = rows.filter((r) => r.key !== key);
		linkErrors = [];
		await tick();
		document.getElementById('add-link')?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !assignment) return;
		formError = null;
		const check = checkLinks(rows);
		linkErrors = check.errors;
		if (!check.ok) {
			formError =
				rows.length > MAX_LINKS
					? `You can add up to ${MAX_LINKS} links.`
					: 'Fix the links marked below, then save again.';
			return;
		}
		const newTitle = titleDraft.trim();
		const titleOverride = newTitle && newTitle !== assignment.title ? newTitle : null;
		const newDescription = normalizeDescription(descDraft, originalDescription);
		let due: string | null = null;
		if (partial?.due_at_override && dueDraft === isoToLocalInput(partial.due_at_override)) {
			// Untouched: keep it exactly as stored (it may be a date with no time).
			due = partial.due_at_override;
		} else if (dueDraft && dueDraft !== isoToLocalInput(assignment.due_at)) {
			due = localInputToIso(dueDraft);
			if (due === null) {
				formError = 'That date and time isn’t valid.';
				return;
			}
		}
		const unchanged = titleOverride === null && newDescription === null && due === null && check.links.length === 0;

		// The student's changes show now. They're saved in the background and put back if that fails.
		const previous = partial;
		const input = {
			title_override: titleOverride,
			description: newDescription,
			added_links: check.links,
			due_at_override: due,
			shared
		};
		const course = courseId;
		const work = workId;
		saving = true;
		partial = unchanged
			? null
			: { ...input, description_diff_stale: false, updated_at: new Date().toISOString() };
		// A reload still on its way has the old edit.
		++token;
		void stopEdit();
		try {
			if (!unchanged) {
				const res = await savePartial(course, work, input);
				if (course === courseId && work === workId) partial = res.partial;
			} else if (previous) {
				// Everything is back to Classroom's version, so there's nothing to keep.
				await deletePartial(course, work);
			}
			++token;
			clearDraft(draftKeyFor(course, work));
			if (course === courseId && work === workId) status = 'Saved.';
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (course !== courseId || work !== workId) return;
			// Back to what was saved, with the form open and the student's text still in it.
			partial = previous;
			formError = errorMessage(err, 'Could not save your changes.');
			editing = true;
			await tick();
			document.getElementById('edit-title')?.focus();
		} finally {
			saving = false;
		}
	}

	// The top bar's last breadcrumb.
	$effect(() => {
		uiStore.crumbLeaf = title || null;
		return () => (uiStore.crumbLeaf = null);
	});
</script>

<svelte:head>
	<title>{title ? `${title} — Raven` : 'Assignment — Raven'}</title>
</svelte:head>

<svelte:window onkeydown={onKeydown} />

{#if loading}
	<Skeleton variant="detail" label="Loading assignment" />
{:else if notFound}
	<section class="card empty">
		<h1 class="type-headline">Assignment not found</h1>
		<p class="type-body muted">It may have been removed in Google Classroom, or it isn’t in your account.</p>
		<a href="/classes" class="btn btn-secondary">Back to classes</a>
	</section>
{:else if notLinked}
	<section class="card empty">
		<h1 class="type-headline">Classroom isn’t linked to this class yet</h1>
		<p class="type-body muted">Assignments come from Google Classroom, and this class isn’t matched to one.</p>
		<div class="actions">
			<a href={`/classes/${encodeURIComponent(courseId)}`} class="btn btn-secondary">Back to class</a>
			<a href="/settings/classroom" class="btn btn-ghost">Google Classroom settings</a>
		</div>
	</section>
{:else if loadError}
	<section class="card stack">
		<h1 class="type-headline">Couldn’t load this assignment</h1>
		<div class="alert-error" role="alert">{loadError}</div>
		<div class="actions">
			<button type="button" class="btn btn-primary" onclick={() => load(courseId, workId)}>Try again</button>
			<a href={`/classes/${encodeURIComponent(courseId)}`} class="btn btn-secondary">Back to class</a>
		</div>
	</section>
{:else if assignment}
	<!-- Fields point at this with `form=`, so it doesn't have to wrap the other column's forms. -->
	<form id="edit-form" onsubmit={save} novalidate></form>
	<p class="sr-only" role="status">{status}</p>
	<p class="sr-only" role="status">{matchStatus}</p>

	<header class="head">
		{#if editing}
			<div class="head-main fields">
				<h1 class="sr-only">Editing {title}</h1>
				<label class="sr-only" for="edit-title">Title</label>
				<input
					id="edit-title"
					class="input title-input"
					type="text"
					maxlength="300"
					autocomplete="off"
					form="edit-form"
					bind:value={titleDraft}
					disabled={saving}
				/>
				<div class="due-row">
					<label class="type-body-sm muted" for="edit-due">Due</label>
					<input
						id="edit-due"
						class="input due-input"
						type="datetime-local"
						form="edit-form"
						bind:value={dueDraft}
						disabled={saving}
					/>
				</div>
			</div>
			<div class="head-actions">
				<button type="button" class="btn btn-secondary" onclick={cancelEdit} disabled={saving}>Cancel</button>
				<button type="submit" class="btn btn-primary" form="edit-form" disabled={saving}>
					{saving ? 'Saving…' : 'Save changes'}
				</button>
			</div>
		{:else}
			<div class="head-main">
				<h1 class="type-headline" style:view-transition-name={itemTitleTransitionName('gc', workId)}>{title}</h1>
				<p class="meta tabular-nums">
					<span class="dot" style:background-color={resolveClassColorVar(home?.id ?? '', home?.name ?? '', privacyStore.classColors)} aria-hidden="true"></span>
					<span>{meta}</span>
				</p>
			</div>
			<button type="button" id="edit-open" class="pencil" disabled={saving} aria-label="Edit assignment info" title="Edit assignment info" onclick={startEdit}>
				<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.500l4 4" />
				</svg>
			</button>
		{/if}
	</header>

	{#if editing && formError}
		<div class="alert-error form-error" role="alert">{formError}</div>
	{/if}

	<div class="layout">
		<div class="main-col">
			<section class="card stack" aria-labelledby="instructions-h">
				<h2 id="instructions-h" class="type-title">Instructions</h2>
				{#if partial?.description_diff_stale}
					<div class="alert-info" role="status">Your teacher updated these instructions since you changed them.</div>
				{/if}
				{#if editing}
					<textarea
						class="input textarea"
						rows="8"
						aria-labelledby="instructions-h"
						form="edit-form"
						bind:value={descDraft}
						disabled={saving}
					></textarea>
				{:else if description}
					<p class="description type-body">{description}</p>
				{:else}
					<p class="type-body muted">Your teacher didn’t add instructions.</p>
				{/if}

				{#if editing || materials.length > 0}
					<div class="materials-block">
						<h3 class="type-body-sm muted materials-h">Materials</h3>
						<!-- While editing, the student's own links are the rows below. -->
						<MaterialsList materials={editing ? assignment.materials : materials} />

						{#if editing}
							{#each rows as row, i (row.key)}
								{@const err = linkErrors[i] ?? null}
								<div class="link-row">
									<input
										id={`link-title-${row.key}`}
										class="input"
										type="text"
										placeholder="Name (optional)"
										aria-label={`Name of link ${i + 1}`}
										autocomplete="off"
										maxlength="200"
										form="edit-form"
										bind:value={row.title}
										disabled={saving}
									/>
									<input
										class="input"
										type="url"
										inputmode="url"
										placeholder="https://"
										aria-label={`Address of link ${i + 1}`}
										autocomplete="off"
										autocapitalize="off"
										spellcheck="false"
										form="edit-form"
										bind:value={row.url}
										disabled={saving}
										aria-invalid={err ? 'true' : undefined}
										aria-describedby={err ? `link-err-${row.key}` : undefined}
									/>
									<button
										type="button"
										class="btn btn-ghost btn-sm"
										aria-label={`Remove link ${i + 1}`}
										onclick={() => removeRow(row.key)}
										disabled={saving}
									>
										Remove
									</button>
									{#if err}
										<p class="field-error" id={`link-err-${row.key}`}>{err}</p>
									{/if}
								</div>
							{/each}
							<div>
								<button
									type="button"
									id="add-link"
									class="btn btn-secondary btn-sm"
									onclick={addRow}
									disabled={saving || rows.length >= MAX_LINKS}
								>
									Add a link
								</button>
							</div>
						{/if}
					</div>
				{/if}

				{#if editing}
					<div class="edit-foot">
						<div class="share">
							<label class="check-row">
								<input type="checkbox" form="edit-form" bind:checked={shared} disabled={saving} />
								<span class="type-body-sm">Share my changes</span>
							</label>
							<InfoTip
								label="About sharing"
								text="Your changes only show in Raven. Sharing lets classmates get suggestions from them, once that arrives."
							/>
						</div>
						{#if partial}
							<button type="button" class="btn btn-ghost btn-sm" onclick={() => fillForm(null)} disabled={saving}>
								Reset to Classroom’s version
							</button>
						{/if}
					</div>
					<!-- Touch devices and narrow screens: only Cancel and Save ride above the keyboard. -->
					<div class="foot-actions">
						<button type="button" class="btn btn-secondary" onclick={cancelEdit} disabled={saving}>Cancel</button>
						<button type="submit" class="btn btn-primary" form="edit-form" disabled={saving}>
							{saving ? 'Saving…' : 'Save changes'}
						</button>
					</div>
				{/if}
			</section>

			{#if hasFlag('assignment_scratch')}
				<ScratchSpace {courseId} {workId} />
			{/if}
		</div>

		<aside class="side-col" aria-label="Your work">
			<section class="card stack" aria-labelledby="work-h">
				<div class="card-head">
					<h2 id="work-h" class="type-title" tabindex="-1">Your work</h2>
					<span class="type-body-sm muted" class:overdue>{overdue ? 'Overdue' : (sub?.label ?? 'Assigned')}</span>
				</div>
				{#if classroomLink}
					<a href={classroomLink} class="btn btn-primary btn-block" target="_blank" rel="noopener noreferrer">
						{sub?.tone === 'done' ? 'Open in Google Classroom' : 'Turn in on Google Classroom'}<span class="sr-only">
							(opens in a new tab)</span
						>
					</a>
				{:else}
					<p class="field-hint">Turn this in from the Google Classroom app.</p>
				{/if}
			</section>

			{#if matching && hasGradeCard}
				<section class="card stack" aria-labelledby="sv-grade-h">
					<h2 id="sv-grade-h" class="type-title" tabindex="-1">Grade</h2>
					{#each workLinks as link (assignmentPairKey(link))}
						{@const unlinking = unlinkingKey === assignmentPairKey(link)}
						{#if link.sv_summary}
							<LinkedScoreBadge summary={link.sv_summary} {unlinking} onUnlink={() => unlink(link)} />
						{:else}
							<div class="card-head">
								<p class="type-body-sm muted">Linked to StudentVUE</p>
								<button
									type="button"
									class="btn btn-ghost btn-sm"
									disabled={unlinkingKey !== null}
									onclick={() => unlink(link)}
								>
									{unlinking ? 'Unlinking…' : 'Unlink'}
								</button>
							</div>
						{/if}
					{/each}
					{#if unlinkError}
						<div class="alert-error" role="alert">{unlinkError}</div>
					{/if}
					<SuggestionsButton
						context="gc"
						suggestions={workSuggestions}
						focusAfter="sv-grade-h"
						onConfirm={(s) => resolveSuggestion(s, 'confirm')}
						onReject={(s) => resolveSuggestion(s, 'reject')}
					/>
					{#if workLinks.length === 0 && workSuggestions.length === 0 && candidates.length > 0}
						<div class="manual-link">
							<ManualAssignmentLink {candidates} placeholder="Link a StudentVUE assignment…" onLink={linkManually} />
						</div>
					{/if}
				</section>
			{/if}
		</aside>
	</div>
{/if}

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-md);
		padding-bottom: var(--space-sm);
		margin-bottom: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	@media (min-width: 640px) {
		.head {
			padding-bottom: var(--space-md);
			margin-bottom: var(--space-lg);
		}
	}

	.head-main {
		flex: 1 1 240px;
		min-width: 0;
	}

	.head-main h1 {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.meta {
		display: flex;
		align-items: baseline;
		gap: var(--space-xs);
		margin: var(--space-xs) 0 0;
		font-size: 14px;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.dot {
		flex-shrink: 0;
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
	}

	.pencil {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 36px;
		min-height: 36px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.pencil:hover {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
	}

	@media (max-width: 767px) {
		.pencil {
			width: 44px;
			min-height: 44px;
		}
	}

	.fields {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		max-width: 672px;
	}

	.title-input {
		font-family: var(--font-display);
		font-size: 20px;
		font-weight: 600;
	}

	.due-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.due-input {
		width: auto;
		max-width: 100%;
		min-width: 0;
	}

	.head-actions {
		display: flex;
		gap: var(--space-xs);
	}

	.form-error {
		margin-bottom: var(--space-md);
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
	}

	@media (min-width: 1024px) {
		.layout {
			grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
			gap: var(--space-lg);
			align-items: start;
		}
	}

	/* On phones the Classroom button comes first, since that's where the work gets turned in. */
	@media (max-width: 1023px) {
		.side-col {
			order: -1;
		}
	}

	.main-col,
	.side-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.card-head h2,
	.card-head p {
		margin: 0;
	}

	.overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	.description {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.textarea {
		resize: vertical;
		min-height: 140px;
		font-family: var(--font-sans);
	}

	.materials-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.materials-h {
		margin: 0;
		font-weight: 600;
	}

	.link-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-xs);
		align-items: center;
	}

	@media (min-width: 640px) {
		.link-row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
		}
	}

	.link-row .field-error {
		grid-column: 1 / -1;
		margin: 0;
	}

	.edit-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.foot-actions {
		display: none;
		justify-content: flex-end;
		gap: var(--space-sm);
	}

	/* On phones, tablets and any touch device (iPad landscape included) the top Save is
	   replaced by a sticky one, kept above the bottom nav and the on-screen keyboard. */
	[form='edit-form']:is(input, textarea) {
		scroll-margin-bottom: 160px;
	}

	@media (max-width: 1023px), (pointer: coarse) {
		.head-actions {
			display: none;
		}

		.foot-actions {
			display: flex;
			position: sticky;
			bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + var(--keyboard-inset, 0px));
			z-index: 5;
			padding: var(--space-sm) 0;
			border-top: 1px solid var(--color-outline-variant);
			background-color: var(--color-card);
		}
	}

	/* Wide touch screens (iPad landscape) have no bottom nav. */
	@media (min-width: 1024px) and (pointer: coarse) {
		.foot-actions {
			bottom: calc(env(safe-area-inset-bottom) + var(--keyboard-inset, 0px));
		}
	}

	.share {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
