<script lang="ts">
	import { tick } from 'svelte';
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
	import AssignmentSuggestionsBar from '$lib/components/matching/AssignmentSuggestionsBar.svelte';
	import LinkedScoreBadge from '$lib/components/matching/LinkedScoreBadge.svelte';
	import ManualAssignmentLink from '$lib/components/matching/ManualAssignmentLink.svelte';
	import { assignmentPairKey, pointsLabel } from '$lib/components/matching/helpers';
	import {
		deletePartial,
		getAssignment,
		savePartial,
		setPartialShared,
		type AssignmentResponse,
		type PartialDto
	} from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { accentVar } from '$lib/classes/accent';
	import MaterialsList from '$lib/components/classroom/MaterialsList.svelte';
	import {
		checkLinks,
		isClassroomCourse,
		isOverdue,
		isoToLocalInput,
		itemTypeLabel,
		localInputToIso,
		MAX_LINKS,
		normalizeDescription,
		safeHttpUrl,
		submissionInfo
	} from '$lib/components/classroom/helpers';
	import { formatDate, formatDateTime, formatPoints } from '$lib/format';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';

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
	let courseName = $state('Class');
	/** StudentVUE matching; `null` (not paired, or it failed) just hides that part of the page. */
	let matching = $state<AssignmentMatchingResponse | null>(null);
	let unlinkingKey = $state<string | null>(null);
	let unlinkError = $state<string | null>(null);
	let matchStatus = $state('');

	// Edit form
	let descDraft = $state('');
	let rows = $state<LinkRow[]>([]);
	let dueDraft = $state('');
	let shared = $state(true);
	let baseline = $state('');
	let nextKey = 1;

	let showOriginal = $state(false);
	let saving = $state(false);
	let sharing = $state(false);
	let removing = $state(false);
	let confirmingRemove = $state(false);
	let formError = $state<string | null>(null);
	let linkErrors = $state<(string | null)[]>([]);
	let status = $state('');

	const assignment = $derived(data?.assignment ?? null);
	const originalDescription = $derived(assignment?.description ?? null);
	const effectiveDue = $derived(partial?.due_at_override ?? assignment?.due_at ?? null);
	const sub = $derived(submissionInfo(assignment?.submission_state));
	const overdue = $derived(isOverdue(effectiveDue, assignment?.submission_state));
	const classroomLink = $derived(safeHttpUrl(assignment?.alternate_link));
	const hasEditedDescription = $derived(partial?.description != null && partial.description !== '');
	const shownDescription = $derived(
		hasEditedDescription && !showOriginal ? (partial?.description ?? '') : (originalDescription ?? '')
	);
	const savedLinks = $derived(
		(partial?.added_links ?? []).flatMap((l) => {
			const href = safeHttpUrl(l.url);
			return href ? [{ title: l.title || href, href }] : [];
		})
	);

	function snapshot(desc: string, list: LinkRow[], due: string): string {
		return JSON.stringify({
			d: desc.replace(/\r\n/g, '\n').trim(),
			l: list.map((r) => [r.title.trim(), r.url.trim()]),
			t: due
		});
	}

	const dirty = $derived(snapshot(descDraft, rows, dueDraft) !== baseline);

	/** Fills the form from what is stored (or from Classroom's own text when there is no edit yet). */
	function resetForm(from: PartialDto | null, original: string | null) {
		descDraft = from?.description ?? original ?? '';
		rows = (from?.added_links ?? []).map((l) => ({ key: nextKey++, title: l.title, url: l.url }));
		dueDraft = isoToLocalInput(from?.due_at_override ?? null);
		shared = from ? from.shared : true;
		baseline = snapshot(descDraft, rows, dueDraft);
		linkErrors = [];
		formError = null;
		confirmingRemove = false;
	}

	let token = 0;

	async function load(course: string, work: string) {
		const mine = ++token;
		loading = true;
		loadError = null;
		notFound = false;
		notLinked = false;
		data = null;
		partial = null;
		status = '';
		showOriginal = false;
		++matchToken;
		matching = null;
		unlinkingKey = null;
		unlinkError = null;
		matchStatus = '';
		try {
			if (!studentVueStore.loaded) {
				try {
					await studentVueStore.refresh();
				} catch (err) {
					if (await redirectIfUnauthorized(err)) return;
				}
				if (mine !== token) return;
			}
			const row = studentVueStore.courses.find((c) => c.id === course) ?? null;
			if (row) courseName = row.name;
			if (!row || !isClassroomCourse(row)) {
				if (row) notLinked = true;
				else notFound = true;
				return;
			}
			// Not awaited: the assignment never waits on matching.
			if ((row.linked_course_ids?.length ?? 0) > 0) void loadMatching(course);
			const res = await getAssignment(course, work);
			if (mine !== token) return;
			data = res;
			partial = res.partial;
			resetForm(res.partial, res.assignment.description);
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 404) notFound = true;
			else loadError = errorMessage(err, 'Could not load this assignment.');
		} finally {
			if (mine === token) loading = false;
		}
	}

	$effect(() => {
		const c = courseId;
		const w = workId;
		if (!c || !w) return;
		void load(c, w);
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
		return (matching.sv_candidates ?? []).flatMap((c) => {
			const id = JSON.stringify([c.sv_course_id, c.sv_assignment_id]);
			if (taken.has(id)) return [];
			const meta = [pointsLabel(c.points_possible), c.due_date ? `Due ${formatDate(c.due_date)}` : '']
				.filter(Boolean)
				.join(' · ');
			return [{ id, label: c.name, meta }];
		});
	});

	async function focusMatch() {
		await tick();
		(document.getElementById('sv-grade-h') ?? document.querySelector<HTMLElement>('.manual-link select'))?.focus();
	}

	/** Throws on failure so the suggestions bar can show the error next to the pair. */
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
		if (workSuggestions.length === 0) await focusMatch();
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

	// ---- Links ----

	function addRow() {
		if (rows.length >= MAX_LINKS) return;
		rows = [...rows, { key: nextKey++, title: '', url: '' }];
		linkErrors = [];
		status = '';
	}

	async function removeRow(key: number) {
		const i = rows.findIndex((r) => r.key === key);
		rows = rows.filter((r) => r.key !== key);
		linkErrors = [];
		status = `Link ${i + 1} removed.`;
		// The button that was clicked is gone: move on to the next row, or "Add a link".
		await tick();
		const next = rows[i];
		(next ? document.getElementById(`link-title-${next.key}`) : document.getElementById('add-link'))?.focus();
	}

	async function askRemove() {
		confirmingRemove = true;
		await tick();
		document.getElementById('remove-h')?.focus();
	}

	async function cancelRemove() {
		confirmingRemove = false;
		await tick();
		document.getElementById('remove-open')?.focus();
	}

	// ---- Save / share / remove ----

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		formError = null;
		status = '';
		const check = checkLinks(rows);
		linkErrors = check.errors;
		if (!check.ok) {
			formError =
				rows.length > MAX_LINKS
					? `You can add up to ${MAX_LINKS} links.`
					: 'Fix the links marked below, then save again.';
			return;
		}
		const description = normalizeDescription(descDraft, originalDescription);
		const due = localInputToIso(dueDraft);
		if (dueDraft && due === null) {
			formError = 'That date and time isn’t valid.';
			return;
		}
		if (description === null && check.links.length === 0 && due === null) {
			formError = partial
				? 'There’s nothing left to save. Use “Remove my edit” to go back to the Classroom version.'
				: 'Change the description, add a link or set your own due date first.';
			return;
		}
		saving = true;
		try {
			const res = await savePartial(courseId, workId, {
				description,
				added_links: check.links,
				due_at_override: due,
				shared
			});
			partial = res.partial;
			resetForm(res.partial, originalDescription);
			status = 'Saved your edit.';
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			formError = errorMessage(err, 'Could not save your edit.');
		} finally {
			saving = false;
		}
	}

	async function onShareChange(event: Event & { currentTarget: HTMLInputElement }) {
		const next = event.currentTarget.checked;
		if (!partial) {
			shared = next;
			return;
		}
		// An existing edit: sharing is a quick toggle that doesn't touch the other fields.
		shared = next;
		sharing = true;
		formError = null;
		status = '';
		try {
			const res = await setPartialShared(courseId, workId, next);
			partial = res.partial;
			shared = res.partial.shared;
			status = next ? 'Your edit is shared.' : 'Your edit is private again.';
		} catch (err) {
			shared = !next;
			if (await redirectIfUnauthorized(err)) return;
			formError = errorMessage(err, 'Could not change sharing.');
		} finally {
			sharing = false;
		}
	}

	async function removeEdit() {
		removing = true;
		formError = null;
		status = '';
		try {
			await deletePartial(courseId, workId);
			partial = null;
			showOriginal = false;
			resetForm(null, originalDescription);
			status = 'Removed your edit. You’re seeing the Classroom version.';
			// The confirm panel and the Remove button are both gone: land on the edit section.
			await tick();
			document.getElementById('edit-h')?.focus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			formError = errorMessage(err, 'Could not remove your edit.');
		} finally {
			removing = false;
		}
	}

	const busy = $derived(saving || sharing || removing);

	// The top bar's last breadcrumb.
	$effect(() => {
		uiStore.crumbLeaf = assignment?.title ?? null;
		return () => (uiStore.crumbLeaf = null);
	});
</script>

<svelte:head>
	<title>{assignment ? `${assignment.title} — Raven` : 'Assignment — Raven'}</title>
</svelte:head>

{#if loading}
	<p class="type-body muted" role="status">Loading assignment…</p>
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
	<div class="page-header" style:--accent={accentVar(courseName)}>
		<div class="title-block">
			<span class="accent-bar" aria-hidden="true"></span>
			<div class="head-main">
				<h1 class="type-headline">{assignment.title}</h1>
				<dl class="facts tabular-nums">
					<div>
						<dt>Due</dt>
						<dd class:overdue>
							{#if effectiveDue}
								{formatDateTime(effectiveDue)}
								{#if partial?.due_at_override}
									<span class="subtle">(your date)</span>
								{/if}
							{:else}
								No due date
							{/if}
						</dd>
					</div>
					<div>
						<dt>Points</dt>
						<dd>{assignment.max_points !== null ? formatPoints(assignment.max_points) : '—'}</dd>
					</div>
					{#if sub}
						<div>
							<dt>Status</dt>
							<dd><span class="badge" class:badge-error={overdue}>{overdue ? 'Overdue' : sub.label}</span></dd>
						</div>
					{/if}
				</dl>
			</div>
		</div>
	</div>

	<div class="layout">
		<div class="stack main-col">
			<p class="sr-only" role="status">{matchStatus}</p>
			{#if matching}
				{#if workLinks.length > 0}
					<section class="sv-grade" aria-labelledby="sv-grade-h">
						<h2 id="sv-grade-h" class="type-subtitle" tabindex="-1">StudentVUE grade</h2>
						{#each workLinks as link (assignmentPairKey(link))}
							{@const unlinking = unlinkingKey === assignmentPairKey(link)}
							{#if link.sv_summary}
								<LinkedScoreBadge summary={link.sv_summary} {unlinking} onUnlink={() => unlink(link)} />
							{:else}
								<div class="bare-link">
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
					</section>
				{/if}
				<div class="bar-slot">
					<AssignmentSuggestionsBar
						context="gc"
						suggestions={workSuggestions}
						onConfirm={(s) => resolveSuggestion(s, 'confirm')}
						onReject={(s) => resolveSuggestion(s, 'reject')}
					/>
				</div>
				{#if workLinks.length === 0 && workSuggestions.length === 0 && candidates.length > 0}
					<div class="manual-link">
						<ManualAssignmentLink {candidates} placeholder="Link a StudentVUE assignment…" onLink={linkManually} />
					</div>
				{/if}
			{/if}

			<section class="card stack" aria-labelledby="instructions-h">
				<div class="section-head">
					<h2 id="instructions-h" class="type-title">Instructions</h2>
					{#if hasEditedDescription}
						<div class="segmented" role="group" aria-label="Which instructions to show">
							<button type="button" aria-pressed={!showOriginal} onclick={() => (showOriginal = false)}>
								Your edit
							</button>
							<button type="button" aria-pressed={showOriginal} onclick={() => (showOriginal = true)}>
								Classroom original
							</button>
						</div>
					{/if}
				</div>
				{#if partial?.description_diff_stale}
					<div class="alert-info" role="status">
						Your teacher updated the instructions since your last edit — review and re-save if needed.
					</div>
				{/if}
				{#if shownDescription}
					<p class="description type-body">{shownDescription}</p>
				{:else}
					<p class="type-body muted">Your teacher didn’t add instructions.</p>
				{/if}
			</section>

			{#if assignment.materials.length > 0}
				<section class="card stack" aria-labelledby="materials-h">
					<h2 id="materials-h" class="type-title">Teacher’s materials</h2>
					<MaterialsList materials={assignment.materials} label="Teacher’s materials" />
				</section>
			{/if}

			{#if savedLinks.length > 0}
				<section class="card stack" aria-labelledby="mylinks-h">
					<h2 id="mylinks-h" class="type-title">Your links</h2>
					<ul class="link-list">
						{#each savedLinks as l (l.href)}
							<li>
								<a href={l.href} class="link" target="_blank" rel="noopener noreferrer">
									{l.title}<span class="sr-only"> (opens in a new tab)</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<section class="card stack" aria-labelledby="edit-h">
				<div class="title-tip">
					<h2 id="edit-h" class="type-title" tabindex="-1">Your edit</h2>
					<InfoTip
						label="About your edit"
						text="Add notes, study links or your own due date. It only changes what you see in Raven, not Google Classroom."
					/>
				</div>

				<form class="stack" onsubmit={save} novalidate>
					<div class="field">
						<label class="field-label" for="edit-desc">Description</label>
						<textarea
							id="edit-desc"
							class="input textarea"
							rows="6"
							bind:value={descDraft}
							disabled={busy}
						></textarea>
					</div>

					<fieldset class="field links">
						<legend class="field-label">Study links</legend>
						{#each rows as row, i (row.key)}
							{@const err = linkErrors[i] ?? null}
							<div class="link-row">
								<div class="field">
									<label class="field-label" for={`link-title-${row.key}`}>
										Title <span class="optional">(optional)</span><span class="sr-only"> of link {i + 1}</span>
									</label>
									<input
										id={`link-title-${row.key}`}
										class="input"
										type="text"
										autocomplete="off"
										maxlength="200"
										bind:value={row.title}
										disabled={busy}
									/>
								</div>
								<div class="field">
									<label class="field-label" for={`link-url-${row.key}`}>
										Link<span class="sr-only"> {i + 1} address</span>
									</label>
									<input
										id={`link-url-${row.key}`}
										class="input"
										type="url"
										inputmode="url"
										autocomplete="off"
										autocapitalize="off"
										spellcheck="false"
										placeholder="https://"
										bind:value={row.url}
										disabled={busy}
										aria-invalid={err ? 'true' : undefined}
										aria-describedby={err ? `link-err-${row.key}` : undefined}
									/>
									{#if err}
										<p class="field-error" id={`link-err-${row.key}`}>{err}</p>
									{/if}
								</div>
								<button
									type="button"
									class="btn btn-secondary btn-sm remove-link"
									onclick={() => removeRow(row.key)}
									disabled={busy}
									aria-label={`Remove link ${i + 1}`}
								>
									Remove
								</button>
							</div>
						{/each}
						<div>
							<button
								type="button"
								id="add-link"
								class="btn btn-secondary btn-sm"
								onclick={addRow}
								disabled={busy || rows.length >= MAX_LINKS}
							>
								Add a link
							</button>
						</div>
					</fieldset>

					<div class="field due">
						<label class="field-label" for="edit-due">Your due date and time</label>
						<div class="due-row">
							<input
								id="edit-due"
								class="input"
								type="datetime-local"
								bind:value={dueDraft}
								disabled={busy}
								aria-describedby={assignment.due_at ? 'edit-due-hint' : undefined}
							/>
							{#if dueDraft}
								<button type="button" class="btn btn-secondary btn-sm" onclick={() => (dueDraft = '')} disabled={busy}>
									Clear
								</button>
							{/if}
						</div>
						{#if assignment.due_at}
							<p class="field-hint tabular-nums" id="edit-due-hint">
								Classroom says {formatDateTime(assignment.due_at)}.
							</p>
						{/if}
					</div>

					<div class="field">
						<div class="share-row">
							<label class="check-row share-check" for="edit-share">
								<input
									id="edit-share"
									type="checkbox"
									checked={shared}
									onchange={onShareChange}
									disabled={busy}
								/>
								<span class="field-label">Share this edit</span>
							</label>
							<InfoTip
								label="About sharing edits"
								text="Lets classmates get suggestions from your edit, once that arrives. Change it any time."
							/>
						</div>
					</div>

					{#if formError}
						<div class="alert-error" role="alert">{formError}</div>
					{/if}
					<p class="status" class:sr-only={!status} role="status">{status}</p>

					<div class="actions">
						<button type="submit" class="btn btn-primary" disabled={busy || !dirty}>
							{saving ? 'Saving…' : 'Save my edit'}
						</button>
						{#if partial && !confirmingRemove}
							<button type="button" id="remove-open" class="btn btn-danger" onclick={askRemove} disabled={busy}>
								Remove my edit
							</button>
						{/if}
					</div>

					{#if confirmingRemove}
						<div class="confirm" role="group" aria-labelledby="remove-h">
							<h3 id="remove-h" class="type-subtitle" tabindex="-1">Remove your edit?</h3>
							<p class="type-body muted">
								You’ll see the Classroom version again.
							</p>
							<div class="actions">
								<button type="button" class="btn btn-danger" onclick={removeEdit} disabled={removing}>
									{removing ? 'Removing…' : 'Yes, remove it'}
								</button>
								<button type="button" class="btn btn-secondary" onclick={cancelRemove} disabled={removing}>
									Keep it
								</button>
							</div>
						</div>
					{/if}
				</form>
			</section>
		</div>

		<aside class="side-col" aria-label="Submit in Google Classroom">
			{#if classroomLink}
				<a href={classroomLink} class="btn btn-primary btn-block" target="_blank" rel="noopener noreferrer">
					Turn in on Google Classroom<span class="sr-only"> (opens in a new tab)</span>
				</a>
			{:else}
				<p class="field-hint">Turn this in from the Google Classroom app.</p>
			{/if}
		</aside>
	</div>
{/if}

<style>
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

	.head-main {
		min-width: 0;
	}

	.head-main h1 {
		overflow-wrap: anywhere;
	}

	.facts {
		margin: var(--space-sm) 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs) var(--space-lg);
	}

	.facts dt {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.facts dd {
		margin: 0;
		font-size: 14px;
	}

	.facts dd.overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	.subtle {
		font-size: 12px;
		font-weight: 400;
		color: var(--color-on-surface-variant);
	}

	.title-tip {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-md);
	}

	@media (min-width: 1024px) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 280px;
			align-items: start;
		}

		.side-col {
			position: sticky;
			top: calc(var(--topbar-h) + var(--space-md));
		}
	}

	/* On phones the Classroom button comes first, since that's where the work gets turned in. */
	@media (max-width: 1023px) {
		.side-col {
			order: -1;
		}
	}

	.main-col {
		min-width: 0;
	}

	.sv-grade {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.sv-grade h2,
	.bare-link p {
		margin: 0;
	}

	.bare-link {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: 4px 4px 4px 14px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	/* No box of its own, so an empty bar adds no extra gap to the stack. */
	.bar-slot {
		display: contents;
	}

	.section-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.section-head h2 {
		margin: 0;
	}

	.description {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		max-width: 70ch;
	}

	.link-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		overflow-wrap: anywhere;
	}

	.textarea {
		resize: vertical;
		min-height: 120px;
		font-family: var(--font-sans);
	}

	.links {
		border: none;
		padding: 0;
		margin: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.links legend {
		padding: 0;
		margin-bottom: var(--space-xs);
	}

	.link-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
	}

	@media (min-width: 640px) {
		.link-row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto;
			align-items: start;
		}

		.remove-link {
			margin-top: 22px;
		}
	}

	.optional {
		font-weight: 400;
		color: var(--color-on-surface-variant);
	}

	.field-error {
		margin: 0;
		font-size: 12px;
		line-height: 17px;
		color: var(--color-error);
		font-weight: 500;
	}

	.due-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
		align-items: center;
	}

	.due-row .input {
		width: auto;
		flex: 0 1 260px;
		font-variant-numeric: tabular-nums;
	}

	.share-row {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.share-check {
		min-height: 36px;
		padding: 4px 0;
		align-items: center;
	}

	.share-check input[type='checkbox'] {
		margin: 0;
	}

	.status {
		margin: 0;
		min-height: 1em;
		font-size: 13px;
		font-weight: 500;
		color: var(--color-primary);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
	}

	.confirm h3,
	.confirm p {
		margin: 0;
	}

	#sv-grade-h:focus,
	#edit-h:focus,
	#remove-h:focus {
		outline: none;
	}

	#sv-grade-h:focus-visible,
	#edit-h:focus-visible,
	#remove-h:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
