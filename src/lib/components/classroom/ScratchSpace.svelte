<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { deleteScratch, getScratch, saveScratch } from '$lib/api/scratch';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { formatSynced } from '$lib/format';
	import { clearDraft, readDraft, saveDraft } from '$lib/navigation/restore';
	import ScratchCanvas from './ScratchCanvas.svelte';
	import ScratchMarkdownPreview from './ScratchMarkdownPreview.svelte';
	import { toggleTaskLine } from './markdown';
	import {
		SCRATCH_COUNTER_THRESHOLD,
		formatScratchBytes,
		isScratchDirty,
		normalizeScratchText,
		scratchByteLength,
		scratchDraftKey,
		validateScratchText
	} from './scratch';

	interface Props {
		courseId: string;
		workId: string;
	}

	let { courseId, workId }: Props = $props();

	const AUTOSAVE_MS = 1000;

	type ScratchTab = 'notes' | 'canvas';
	type NotesView = 'write' | 'preview';

	let activeTab = $state<ScratchTab>('notes');
	let notesView = $state<NotesView>('write');
	let visitedCanvas = $state(false);
	let canvasStatus = $state('');
	let canvasRef = $state<{ flush: () => void } | null>(null);

	let loaded = $state(false);
	let hidden = $state(false);
	let draft = $state('');
	let savedBody = $state('');
	let updatedAt = $state<string | null>(null);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let status = $state('');
	let undoBody = $state<string | null>(null);

	const byteCount = $derived(scratchByteLength(draft));
	const validationError = $derived(validateScratchText(draft));
	const dirty = $derived(isScratchDirty(draft, savedBody));
	const showCounter = $derived(byteCount >= SCRATCH_COUNTER_THRESHOLD);
	const hasContent = $derived(draft.trim().length > 0 || savedBody.trim().length > 0);
	const notesHeaderStatus = $derived.by(() => {
		if (saving) return 'Saving…';
		if (dirty) return 'Unsaved';
		if (savedBody.trim().length > 0 && updatedAt) {
			const when = formatSynced(updatedAt);
			return when ? `Saved · ${when}` : 'Saved';
		}
		return '';
	});
	const headerStatus = $derived(activeTab === 'canvas' ? canvasStatus : notesHeaderStatus);

	let loadToken = 0;
	let saveToken = 0;
	let activeAbort: AbortController | null = null;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	function selectTab(tab: ScratchTab) {
		if (activeTab === 'canvas' && tab !== 'canvas') canvasRef?.flush();
		activeTab = tab;
		if (tab === 'canvas') visitedCanvas = true;
	}

	function handleTabKeydown(event: KeyboardEvent) {
		const tabs: ScratchTab[] = ['notes', 'canvas'];
		const idx = tabs.indexOf(activeTab);
		let next: ScratchTab | null = null;
		if (event.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length];
		else if (event.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length];
		else if (event.key === 'Home') next = tabs[0];
		else if (event.key === 'End') next = tabs[tabs.length - 1];
		if (!next) return;
		event.preventDefault();
		selectTab(next);
		document.getElementById(`scratch-tab-${next}`)?.focus();
	}

	function cancelDebounce() {
		if (debounceTimer !== null) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
	}

	function scheduleAutosave(course: string, work: string) {
		cancelDebounce();
		if (!loaded || hidden || validationError !== null) return;
		if (!isScratchDirty(draft, savedBody)) return;
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			if (course === courseId && work === workId) {
				void persist(course, work, draft, false);
			}
		}, AUTOSAVE_MS);
	}

	async function load(course: string, work: string) {
		cancelDebounce();
		activeAbort?.abort();
		const ac = new AbortController();
		activeAbort = ac;
		const mine = ++loadToken;
		++saveToken;

		loaded = false;
		hidden = false;
		saveError = null;
		loadError = null;
		status = '';
		undoBody = null;
		saving = false;
		notesView = 'write';
		canvasStatus = '';

		const key = scratchDraftKey(course, work);
		const localDraft = readDraft<string>(key);

		try {
			const res = await getScratch(course, work, ac.signal);
			if (mine !== loadToken) return;
			const serverBody = res.scratch?.body ?? '';
			savedBody = serverBody;
			updatedAt = res.scratch?.updated_at ?? null;
			if (typeof localDraft === 'string' && isScratchDirty(localDraft, serverBody)) {
				draft = localDraft;
			} else {
				draft = serverBody;
				clearDraft(key);
			}
			loaded = true;
		} catch (err) {
			if (ac.signal.aborted || mine !== loadToken) return;
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 404) {
				// Flag turned off or course unavailable: stay hidden.
				hidden = true;
				return;
			}
			// Keep any unsaved local draft visible so the student never loses work.
			if (typeof localDraft === 'string') {
				draft = localDraft;
			}
			loadError = errorMessage(err, "Couldn't load your scratchpad.");
			loaded = true;
		}
	}

	async function persist(course: string, work: string, text: string, announce: boolean) {
		cancelDebounce();
		const normalized = normalizeScratchText(text);
		const err = validateScratchText(normalized);
		if (err) {
			saveError = err;
			return;
		}
		if (!isScratchDirty(normalized, savedBody)) return;

		const mine = ++saveToken;
		const key = scratchDraftKey(course, work);
		saving = true;
		saveError = null;

		try {
			if (normalized.trim() === '') {
				await deleteScratch(course, work);
				if (mine !== saveToken || course !== courseId || work !== workId) return;
				savedBody = '';
				updatedAt = null;
				if (normalizeScratchText(draft).trim() === '') {
					clearDraft(key);
				}
				if (announce) status = 'Cleared.';
			} else {
				const res = await saveScratch(course, work, normalized);
				if (mine !== saveToken || course !== courseId || work !== workId) return;
				savedBody = res.scratch?.body ?? normalized;
				updatedAt = res.scratch?.updated_at ?? new Date().toISOString();
				if (normalizeScratchText(draft) === normalizeScratchText(savedBody)) {
					clearDraft(key);
				}
				if (announce) status = 'Saved.';
			}
		} catch (error) {
			if (mine !== saveToken || course !== courseId || work !== workId) return;
			if (await redirectIfUnauthorized(error)) return;
			if (error instanceof ApiError && error.status === 404) {
				hidden = true;
				return;
			}
			saveError = errorMessage(error, "Couldn't save your notes. Try again.");
		} finally {
			if (mine === saveToken) saving = false;
		}
	}

	function handleInput() {
		saveError = null;
		undoBody = null;
		const key = scratchDraftKey(courseId, workId);
		if (isScratchDirty(draft, savedBody)) {
			saveDraft(key, draft);
			scheduleAutosave(courseId, workId);
		} else {
			clearDraft(key);
			cancelDebounce();
		}
	}

	function handleToggleTask(lineIndex: number) {
		const next = toggleTaskLine(draft, lineIndex);
		if (next === draft) return;
		draft = next;
		handleInput();
		void persist(courseId, workId, draft, false);
	}

	function handleBlur() {
		if (loaded && !hidden && dirty && validationError === null) {
			void persist(courseId, workId, draft, false);
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
			event.preventDefault();
			if (dirty && validationError === null && !saving) {
				void persist(courseId, workId, draft, true);
			}
		}
	}

	async function handleClear() {
		cancelDebounce();
		const previous = draft.trim() ? draft : savedBody;
		if (!previous.trim()) return;
		const key = scratchDraftKey(courseId, workId);
		undoBody = previous;
		draft = '';
		notesView = 'write';
		saveError = null;
		if (savedBody.trim() === '') {
			clearDraft(key);
			status = 'Cleared.';
			return;
		}
		await persist(courseId, workId, '', true);
	}

	async function handleUndoClear() {
		if (undoBody === null) return;
		const restore = undoBody;
		undoBody = null;
		draft = restore;
		saveDraft(scratchDraftKey(courseId, workId), restore);
		await persist(courseId, workId, restore, true);
	}

	$effect(() => {
		const c = courseId;
		const w = workId;
		if (!c || !w) return;
		untrack(() => void load(c, w));
		return () => {
			cancelDebounce();
			activeAbort?.abort();
		};
	});
</script>

{#if !hidden}
	<section class="card stack scratch" aria-labelledby="scratch-h">
		<div class="scratch-head">
			<h2 id="scratch-h" class="type-title">Scratchpad</h2>
			{#if headerStatus}
				<span class="type-body-sm muted tabular-nums" aria-hidden="true">{headerStatus}</span>
			{/if}
		</div>

		<div class="scratch-bar">
			<div class="segmented" role="tablist" aria-label="Scratchpad mode" tabindex="-1" onkeydown={handleTabKeydown}>
				<button
					id="scratch-tab-notes"
					type="button"
					role="tab"
					aria-selected={activeTab === 'notes'}
					aria-controls="scratch-panel-notes"
					tabindex={activeTab === 'notes' ? 0 : -1}
					onclick={() => selectTab('notes')}
				>
					Notes
				</button>
				<button
					id="scratch-tab-canvas"
					type="button"
					role="tab"
					aria-selected={activeTab === 'canvas'}
					aria-controls="scratch-panel-canvas"
					tabindex={activeTab === 'canvas' ? 0 : -1}
					onclick={() => selectTab('canvas')}
				>
					Canvas
				</button>
			</div>

			{#if activeTab === 'notes'}
				<div class="segmented" role="group" aria-label="Notes view">
					<button type="button" aria-pressed={notesView === 'write'} onclick={() => (notesView = 'write')}>
						Write
					</button>
					<button type="button" aria-pressed={notesView === 'preview'} onclick={() => (notesView = 'preview')}>
						Preview
					</button>
				</div>
			{/if}
		</div>

		<div
			id="scratch-panel-notes"
			class="stack scratch-pane"
			role="tabpanel"
			aria-labelledby="scratch-tab-notes"
			hidden={activeTab !== 'notes'}
		>
			<p class="sr-only" role="status">{status}</p>

			{#if loadError}
				<div class="alert-error scratch-alert" role="alert">
					<span>{loadError}</span>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => load(courseId, workId)}>
						Try again
					</button>
				</div>
			{/if}

			{#if notesView === 'write'}
				<label class="sr-only" for="scratch-input">Scratchpad notes (Markdown supported)</label>
				<textarea
					id="scratch-input"
					class="input scratch-input"
					rows="5"
					placeholder="Steps, checklists (- [ ]), links, or rough work. Markdown supported."
					bind:value={draft}
					oninput={handleInput}
					onblur={handleBlur}
					onkeydown={handleKeydown}
					disabled={!loaded}
					aria-invalid={validationError ? 'true' : undefined}
					aria-describedby={validationError ? 'scratch-err' : showCounter ? 'scratch-count' : undefined}
				></textarea>
			{:else}
				<ScratchMarkdownPreview source={draft} onToggleTask={handleToggleTask} />
			{/if}

			{#if validationError}
				<p id="scratch-err" class="field-error scratch-msg" role="alert">{validationError}</p>
			{:else if saveError}
				<div class="alert-error" role="alert">{saveError}</div>
			{/if}

			{#if hasContent || undoBody !== null || showCounter || dirty}
				<div class="scratch-foot">
					<div class="scratch-meta">
						{#if showCounter}
							<span id="scratch-count" class="type-body-sm muted tabular-nums" class:over={byteCount > 16 * 1024}>
								{formatScratchBytes(byteCount)}
							</span>
						{/if}
						{#if undoBody !== null}
							<button type="button" class="btn btn-ghost btn-sm" onclick={handleUndoClear} disabled={saving}>
								Undo clear
							</button>
						{/if}
					</div>
					<div class="scratch-actions">
						{#if hasContent}
							<button type="button" class="btn btn-ghost btn-sm" onclick={handleClear} disabled={saving}>
								Clear
							</button>
						{/if}
						{#if dirty}
							<button
								type="button"
								class="btn btn-secondary btn-sm"
								onclick={() => persist(courseId, workId, draft, true)}
								disabled={saving || validationError !== null}
							>
								{saving ? 'Saving…' : 'Save notes'}
							</button>
						{/if}
					</div>
				</div>
			{/if}
		</div>

		{#if visitedCanvas}
			<div
				id="scratch-panel-canvas"
				role="tabpanel"
				aria-labelledby="scratch-tab-canvas"
				hidden={activeTab !== 'canvas'}
			>
				<ScratchCanvas
					bind:this={canvasRef}
					{courseId}
					{workId}
					onStatusChange={(next) => (canvasStatus = next)}
					onHide={() => (hidden = true)}
				/>
			</div>
		{/if}
	</section>
{/if}

<style>
	.scratch-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.scratch-head h2 {
		margin: 0;
	}

	.scratch-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.scratch-pane {
		min-width: 0;
	}

	.scratch-pane[hidden],
	[hidden] {
		display: none;
	}

	.scratch-input {
		width: 100%;
		min-height: 120px;
		resize: vertical;
		font-family: var(--font-sans);
		font-size: 14px;
		line-height: 1.5;
	}

	/* 16px on phones prevents iOS zoom on focus (DESIGN.md §4). */
	@media (max-width: 639px) {
		.scratch-input {
			font-size: 16px;
		}
	}

	.scratch-alert {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.scratch-msg {
		margin: 0;
	}

	.scratch-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.scratch-meta,
	.scratch-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
	}

	.over {
		color: var(--color-error);
		font-weight: 600;
	}

	@media (max-width: 767px), (pointer: coarse) {
		.segmented button {
			min-height: 44px;
		}

		.scratch-foot .btn {
			min-height: 44px;
		}
	}
</style>
