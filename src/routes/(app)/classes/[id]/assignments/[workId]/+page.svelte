<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/client';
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
	import { formatDateTime, formatPoints } from '$lib/format';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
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
	<nav aria-label="Breadcrumb" class="crumbs">
		<ol>
			<li><a href="/classes" class="link">Classes</a></li>
			<li><a href={`/classes/${encodeURIComponent(courseId)}`} class="link">{courseName}</a></li>
			<li aria-current="page">{assignment.title}</li>
		</ol>
	</nav>

	<div class="page-header" style:--accent={accentVar(courseName)}>
		<div class="title-block">
			<span class="accent-bar" aria-hidden="true"></span>
			<div class="head-main">
				<h1 class="type-headline">{assignment.title}</h1>
				<dl class="facts tabular-nums">
					<div>
						<dt>Type</dt>
						<dd>{itemTypeLabel(assignment.item_type)}</dd>
					</div>
					<div>
						<dt>Due</dt>
						<dd class:overdue>
							{#if effectiveDue}
								{formatDateTime(effectiveDue)}
								{#if partial?.due_at_override}
									<span class="subtle">
										{assignment.due_at
											? `(your date; Classroom says ${formatDateTime(assignment.due_at)})`
											: '(your date; Classroom has none)'}
									</span>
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
				{#if partial}
					<p class="edited-note">
						<span class="badge badge-primary">Edited</span>
						<span class="subtle">
							You’ve changed this {partial.shared ? 'and shared your edit' : '(private)'}.
						</span>
					</p>
				{/if}
			</div>
		</div>
	</div>

	<div class="layout">
		<div class="stack main-col">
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
				<h2 id="edit-h" class="type-title" tabindex="-1">Your edit</h2>
				<p class="field-hint">
					Add notes, study links or your own due date. This only changes what you see in Raven; Google Classroom
					stays as your teacher set it.
				</p>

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
						<p class="field-hint">Starts from your teacher’s instructions. Change it to fit how you’ll do the work.</p>
					</div>

					<fieldset class="field links">
						<legend class="field-label">Study links</legend>
						{#if rows.length === 0}
							<p class="field-hint">No links yet.</p>
						{/if}
						{#each rows as row, i (row.key)}
							{@const err = linkErrors[i] ?? null}
							<div class="link-row">
								<div class="field">
									<label class="field-label" for={`link-title-${row.key}`}>
										Link {i + 1} title <span class="optional">(optional)</span>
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
									<label class="field-label" for={`link-url-${row.key}`}>Link {i + 1} address</label>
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
								aria-describedby="edit-due-hint"
							/>
							{#if dueDraft}
								<button type="button" class="btn btn-secondary btn-sm" onclick={() => (dueDraft = '')} disabled={busy}>
									Clear
								</button>
							{/if}
						</div>
						<p class="field-hint tabular-nums" id="edit-due-hint">
							{assignment.due_at
								? `Classroom says ${formatDateTime(assignment.due_at)}. Leave this empty to use that.`
								: 'Classroom has no due date. Leave this empty to keep it that way.'}
						</p>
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
								text="Saves your preference for classmate suggestions, coming soon. You can toggle this on or off anytime."
							/>
						</div>
					</div>

					{#if formError}
						<div class="alert-error" role="alert">{formError}</div>
					{/if}
					<p class="status" role="status">{status}</p>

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
								Your description, links and due date go away, and you’ll see the Classroom version again.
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
			<div class="card stack">
				<h2 class="type-title">Turn it in on Classroom</h2>
				<p class="type-body muted">
					Raven only reads Classroom, so you turn in work and send comments to your teacher in Google Classroom itself.
				</p>
				{#if classroomLink}
					<a href={classroomLink} class="btn btn-primary btn-block" target="_blank" rel="noopener noreferrer">
						Open in Google Classroom<span class="sr-only"> (opens in a new tab)</span>
					</a>
				{:else}
					<p class="field-hint">Classroom didn’t give a link for this one. Find it in the Classroom app under this class.</p>
				{/if}
			</div>
		</aside>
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
		overflow-wrap: anywhere;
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

	.edited-note {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		margin: var(--space-sm) 0 0;
	}

	.layout {
		display: grid;
		gap: var(--space-md);
	}

	@media (min-width: 1024px) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 300px;
			align-items: start;
		}

		.side-col {
			position: sticky;
			top: var(--space-md);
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
		min-width: 220px;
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

	#edit-h:focus,
	#remove-h:focus {
		outline: none;
	}

	#edit-h:focus-visible,
	#remove-h:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
