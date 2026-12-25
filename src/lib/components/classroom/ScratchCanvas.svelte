<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import {
		deleteScratchCanvas,
		getScratchCanvas,
		saveScratchCanvas,
		type CanvasColor,
		type CanvasData,
		type CanvasStroke
	} from '$lib/api/scratch';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { formatSynced } from '$lib/format';
	import { clearDraft, readDraft, saveDraft } from '$lib/navigation/restore';
	import {
		CANVAS_BYTES_COUNTER_THRESHOLD,
		CANVAS_COLORS,
		CANVAS_HEIGHT,
		CANVAS_MAX_BYTES,
		CANVAS_MAX_STROKES,
		CANVAS_MIN_POINT_DIST,
		CANVAS_STROKES_COUNTER_THRESHOLD,
		CANVAS_WIDTH,
		CANVAS_WIDTH_PRESETS,
		appendDecimatedPoint,
		canvasByteLength,
		clampCanvasPoint,
		formatCanvasBytes,
		hitTestStroke,
		resolveCanvasColor,
		roundCanvasNum,
		sameCanvasData,
		scratchCanvasDraftKey,
		validateCanvasData
	} from './canvas';

	interface Props {
		courseId: string;
		workId: string;
		onStatusChange?: (status: string) => void;
		onHide?: () => void;
	}

	let { courseId, workId, onStatusChange, onHide }: Props = $props();

	const AUTOSAVE_MS = 6000;
	const MAX_UNDO = 40;

	type Tool = 'pen' | 'eraser';

	let loaded = $state(false);
	let hidden = $state(false);
	// Raw state avoids Svelte proxy overhead when redraw() walks thousands of points per frame.
	let strokes = $state.raw<CanvasStroke[]>([]);
	let savedData = $state.raw<CanvasData | null>(null);
	let updatedAt = $state<string | null>(null);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let announceText = $state('');

	let tool = $state<Tool>('pen');
	let color = $state<CanvasColor>('ink');
	let strokeWidth = $state<number>(CANVAS_WIDTH_PRESETS[1]);
	let undoStack = $state.raw<CanvasStroke[][]>([]);
	let redoStack = $state.raw<CanvasStroke[][]>([]);
	let undoClear = $state.raw<CanvasStroke[] | null>(null);
	let isDark = $state(false);

	let canvasWrapEl = $state<HTMLDivElement | null>(null);
	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let activeStroke = $state.raw<CanvasStroke | null>(null);
	let activePointerId: number | null = null;
	let activePointerType: string | null = null;
	let eraserSnapshot: CanvasStroke[] | null = null;
	let eraserChanged = false;

	const currentData = $derived<CanvasData>({
		v: 1,
		w: CANVAS_WIDTH,
		h: CANVAS_HEIGHT,
		s: strokes
	});
	const byteCount = $derived(canvasByteLength(currentData));
	const dirty = $derived(!sameCanvasData(currentData, savedData));
	const hasStrokes = $derived(strokes.length > 0);
	const showLimitHint = $derived(
		strokes.length >= CANVAS_STROKES_COUNTER_THRESHOLD || byteCount >= CANVAS_BYTES_COUNTER_THRESHOLD
	);
	const headerStatus = $derived.by(() => {
		if (saving) return 'Saving…';
		if (dirty) return 'Unsaved';
		if (savedData && savedData.s.length > 0 && updatedAt) {
			const when = formatSynced(updatedAt);
			return when ? `Saved · ${when}` : 'Saved';
		}
		return '';
	});

	$effect(() => {
		onStatusChange?.(headerStatus);
	});

	let loadToken = 0;
	let saveToken = 0;
	let activeAbort: AbortController | null = null;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	function cloneStrokes(list: CanvasStroke[]): CanvasStroke[] {
		return list.map((st) => ({ c: st.c, w: st.w, p: [...st.p] }));
	}

	function cancelDebounce() {
		if (debounceTimer !== null) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
	}

	function updateDraftAndSchedule(nextStrokes: CanvasStroke[]) {
		const nextData: CanvasData = { v: 1, w: CANVAS_WIDTH, h: CANVAS_HEIGHT, s: nextStrokes };
		const key = scratchCanvasDraftKey(courseId, workId);
		if (!sameCanvasData(nextData, savedData)) {
			saveDraft(key, nextData);
			scheduleAutosave(courseId, workId);
		} else {
			clearDraft(key);
			cancelDebounce();
		}
	}

	function scheduleAutosave(course: string, work: string) {
		cancelDebounce();
		if (!loaded || hidden) return;
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			if (course === courseId && work === workId) {
				void persist(course, work, strokes, false);
			}
		}, AUTOSAVE_MS);
	}

	/** Flush any unsaved strokes immediately (e.g. tab switch, page hide, unmount). */
	export function flush(): void {
		cancelDebounce();
		if (!loaded || hidden || !dirty) return;
		void persist(courseId, workId, strokes, false);
	}

	function pushUndo(snapshot: CanvasStroke[]) {
		undoStack = [...undoStack.slice(-(MAX_UNDO - 1)), cloneStrokes(snapshot)];
		redoStack = [];
		undoClear = null;
	}

	function detectDarkMode(): boolean {
		if (typeof document === 'undefined') return false;
		const attr = document.documentElement.getAttribute('data-theme');
		if (attr === 'dark') return true;
		if (attr === 'light') return false;
		return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
	}

	function redraw() {
		const el = canvasEl;
		if (!el) return;
		const ctx = el.getContext('2d');
		if (!ctx) return;

		const rect = el.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const targetW = Math.round(rect.width * dpr);
		const targetH = Math.round(rect.height * dpr);
		if (el.width !== targetW || el.height !== targetH) {
			el.width = targetW;
			el.height = targetH;
		}

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, el.width, el.height);
		ctx.scale(el.width / CANVAS_WIDTH, el.height / CANVAS_HEIGHT);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';

		const drawStroke = (st: CanvasStroke) => {
			if (st.p.length < 2) return;
			const strokeHex = resolveCanvasColor(st.c, isDark);
			ctx.strokeStyle = strokeHex;
			ctx.fillStyle = strokeHex;
			ctx.lineWidth = st.w;
			if (st.p.length === 2) {
				ctx.beginPath();
				ctx.arc(st.p[0], st.p[1], Math.max(st.w / 2, 0.75), 0, Math.PI * 2);
				ctx.fill();
				return;
			}
			ctx.beginPath();
			ctx.moveTo(st.p[0], st.p[1]);
			for (let i = 2; i < st.p.length; i += 2) {
				ctx.lineTo(st.p[i], st.p[i + 1]);
			}
			ctx.stroke();
		};

		for (const st of strokes) drawStroke(st);
		if (activeStroke) drawStroke(activeStroke);
	}

	function eventPoint(event: { clientX: number; clientY: number }): [number, number] | null {
		const el = canvasEl;
		if (!el) return null;
		const rect = el.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return null;
		const x = ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
		const y = ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
		return clampCanvasPoint(x, y, CANVAS_WIDTH, CANVAS_HEIGHT);
	}

	function eraseAt(x: number, y: number): boolean {
		const radius = Math.max(strokeWidth * 2.5, 14);
		const remaining = strokes.filter((st) => !hitTestStroke(st, x, y, radius));
		if (remaining.length === strokes.length) return false;
		strokes = remaining;
		return true;
	}

	function handlePointerDown(event: PointerEvent) {
		if (!loaded || hidden) return;
		if (event.button !== 0 && event.pointerType === 'mouse') return;
		// Let an active stylus stroke win over a resting palm touch.
		if (activePointerType === 'pen' && event.pointerType === 'touch') return;
		const pt = eventPoint(event);
		if (!pt) return;
		saveError = null;
		activePointerId = event.pointerId;
		activePointerType = event.pointerType;
		canvasEl?.setPointerCapture(event.pointerId);

		if (tool === 'eraser') {
			eraserSnapshot = cloneStrokes(strokes);
			eraserChanged = eraseAt(pt[0], pt[1]);
			return;
		}

		if (strokes.length >= CANVAS_MAX_STROKES) {
			saveError = `Drawing limit reached (${CANVAS_MAX_STROKES} strokes max). Erase or clear to keep drawing.`;
			activePointerId = null;
			activePointerType = null;
			return;
		}

		activeStroke = {
			c: color,
			w: roundCanvasNum(strokeWidth),
			p: [pt[0], pt[1]]
		};
	}

	function handlePointerMove(event: PointerEvent) {
		if (activePointerId !== event.pointerId) return;
		const samples =
			typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
		const events = samples.length > 0 ? samples : [event];

		if (tool === 'eraser') {
			for (const sample of events) {
				const pt = eventPoint(sample);
				if (pt && eraseAt(pt[0], pt[1])) eraserChanged = true;
			}
			return;
		}

		if (!activeStroke) return;
		let nextPoints = activeStroke.p;
		for (const sample of events) {
			const pt = eventPoint(sample);
			if (!pt) continue;
			nextPoints = appendDecimatedPoint(nextPoints, pt[0], pt[1], CANVAS_MIN_POINT_DIST);
		}
		if (nextPoints !== activeStroke.p) {
			activeStroke = { ...activeStroke, p: nextPoints };
		}
	}

	function finishPointer(event: PointerEvent) {
		if (activePointerId !== event.pointerId) return;
		if (canvasEl?.hasPointerCapture(event.pointerId)) {
			canvasEl.releasePointerCapture(event.pointerId);
		}
		activePointerId = null;
		activePointerType = null;

		if (tool === 'eraser') {
			if (eraserChanged && eraserSnapshot) {
				pushUndo(eraserSnapshot);
				updateDraftAndSchedule(strokes);
			}
			eraserSnapshot = null;
			eraserChanged = false;
			return;
		}

		const finished = activeStroke;
		activeStroke = null;
		if (!finished || finished.p.length < 2) return;

		const candidate: CanvasData = {
			v: 1,
			w: CANVAS_WIDTH,
			h: CANVAS_HEIGHT,
			s: [...strokes, finished]
		};
		const err = validateCanvasData(candidate);
		if (err) {
			saveError = err;
			return;
		}
		pushUndo(strokes);
		strokes = candidate.s;
		updateDraftAndSchedule(strokes);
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
		announceText = '';
		undoStack = [];
		redoStack = [];
		undoClear = null;
		saving = false;

		const key = scratchCanvasDraftKey(course, work);
		const localDraft = readDraft<CanvasData>(key);
		const validLocal =
			localDraft && typeof localDraft === 'object' && validateCanvasData(localDraft) === null ? localDraft : null;

		try {
			const res = await getScratchCanvas(course, work, ac.signal);
			if (mine !== loadToken) return;
			const serverData = res.canvas?.data ?? null;
			savedData = serverData ? { ...serverData, s: cloneStrokes(serverData.s) } : null;
			updatedAt = res.canvas?.updated_at ?? null;
			if (validLocal && !sameCanvasData(validLocal, serverData)) {
				strokes = cloneStrokes(validLocal.s);
			} else {
				strokes = serverData ? cloneStrokes(serverData.s) : [];
				clearDraft(key);
			}
			loaded = true;
		} catch (err) {
			if (ac.signal.aborted || mine !== loadToken) return;
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 404) {
				hidden = true;
				onHide?.();
				return;
			}
			if (validLocal) strokes = cloneStrokes(validLocal.s);
			loadError = errorMessage(err, "Couldn't load your drawing.");
			loaded = true;
		}
	}

	async function persist(course: string, work: string, list: CanvasStroke[], announce: boolean) {
		cancelDebounce();
		const payload: CanvasData = {
			v: 1,
			w: CANVAS_WIDTH,
			h: CANVAS_HEIGHT,
			s: cloneStrokes(list)
		};
		if (payload.s.length > 0) {
			const err = validateCanvasData(payload);
			if (err) {
				saveError = err;
				return;
			}
		}
		if (sameCanvasData(payload, savedData)) return;

		const mine = ++saveToken;
		const key = scratchCanvasDraftKey(course, work);
		saving = true;
		saveError = null;

		try {
			if (payload.s.length === 0) {
				await deleteScratchCanvas(course, work);
				if (mine !== saveToken || course !== courseId || work !== workId) return;
				savedData = null;
				updatedAt = null;
				if (strokes.length === 0) clearDraft(key);
				if (announce) announceText = 'Drawing cleared.';
			} else {
				const res = await saveScratchCanvas(course, work, payload);
				if (mine !== saveToken || course !== courseId || work !== workId) return;
				const saved = res.canvas?.data ?? payload;
				savedData = { ...saved, s: cloneStrokes(saved.s) };
				updatedAt = res.canvas?.updated_at ?? new Date().toISOString();
				if (sameCanvasData(currentData, savedData)) clearDraft(key);
				if (announce) announceText = 'Drawing saved.';
			}
		} catch (error) {
			if (mine !== saveToken || course !== courseId || work !== workId) return;
			if (await redirectIfUnauthorized(error)) return;
			if (error instanceof ApiError && error.status === 404) {
				hidden = true;
				onHide?.();
				return;
			}
			saveError = errorMessage(error, "Couldn't save your drawing. Try again.");
		} finally {
			if (mine === saveToken) saving = false;
		}
	}

	function handleUndo() {
		if (undoStack.length === 0) return;
		const previous = undoStack[undoStack.length - 1];
		undoStack = undoStack.slice(0, -1);
		redoStack = [...redoStack.slice(-(MAX_UNDO - 1)), cloneStrokes(strokes)];
		strokes = cloneStrokes(previous);
		saveError = null;
		undoClear = null;
		updateDraftAndSchedule(strokes);
	}

	function handleRedo() {
		if (redoStack.length === 0) return;
		const next = redoStack[redoStack.length - 1];
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack.slice(-(MAX_UNDO - 1)), cloneStrokes(strokes)];
		strokes = cloneStrokes(next);
		saveError = null;
		undoClear = null;
		updateDraftAndSchedule(strokes);
	}

	async function handleClear() {
		if (strokes.length === 0 && !savedData) return;
		cancelDebounce();
		const previous = cloneStrokes(strokes.length > 0 ? strokes : (savedData?.s ?? []));
		pushUndo(strokes);
		// Set after pushUndo because pushUndo resets undoClear.
		undoClear = previous;
		strokes = [];
		saveError = null;
		if (!savedData || savedData.s.length === 0) {
			clearDraft(scratchCanvasDraftKey(courseId, workId));
			announceText = 'Drawing cleared.';
			return;
		}
		await persist(courseId, workId, [], true);
	}

	async function handleUndoClear() {
		if (!undoClear) return;
		const restore = cloneStrokes(undoClear);
		undoClear = null;
		strokes = restore;
		updateDraftAndSchedule(strokes);
		await persist(courseId, workId, restore, true);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (!(event.metaKey || event.ctrlKey)) return;
		const key = event.key.toLowerCase();
		if (key === 'z' && !event.shiftKey) {
			event.preventDefault();
			handleUndo();
		} else if ((key === 'z' && event.shiftKey) || key === 'y') {
			event.preventDefault();
			handleRedo();
		}
	}

	// Flush on tab hide, page hide, or unmount so drawn strokes aren't lost during the 6 s debounce.
	$effect(() => {
		const onPageHide = () => flush();
		const onVisibility = () => {
			if (document.visibilityState === 'hidden') flush();
		};
		window.addEventListener('pagehide', onPageHide);
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			window.removeEventListener('pagehide', onPageHide);
			document.removeEventListener('visibilitychange', onVisibility);
			flush();
		};
	});

	// Track light/dark mode so ink adapts cleanly when the theme switches.
	$effect(() => {
		isDark = detectDarkMode();
		const mql = window.matchMedia('(prefers-color-scheme: dark)');
		const syncTheme = () => (isDark = detectDarkMode());
		mql.addEventListener('change', syncTheme);
		const mo = new MutationObserver(syncTheme);
		mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
		return () => {
			mql.removeEventListener('change', syncTheme);
			mo.disconnect();
		};
	});

	// Handle Cmd/Ctrl+Z and Shift+Z/Y while focus is anywhere inside the canvas widget.
	$effect(() => {
		const el = canvasWrapEl;
		if (!el) return;
		el.addEventListener('keydown', handleKeydown);
		return () => el.removeEventListener('keydown', handleKeydown);
	});

	// Keep canvas backing store crisp across resizes and DPR changes.
	$effect(() => {
		const el = canvasEl;
		if (!el) return;
		const ro = new ResizeObserver(() => redraw());
		ro.observe(el);
		redraw();
		return () => ro.disconnect();
	});

	// Redraw whenever strokes, active stroke, or theme changes.
	$effect(() => {
		void strokes;
		void activeStroke;
		void isDark;
		redraw();
	});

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
	<div bind:this={canvasWrapEl} class="canvas-wrap" role="region" aria-label="Scratchpad canvas">
		<p class="sr-only" role="status">{announceText}</p>

		{#if loadError}
			<div class="alert-error canvas-alert" role="alert">
				<span>{loadError}</span>
				<button type="button" class="btn btn-secondary btn-sm" onclick={() => load(courseId, workId)}>
					Try again
				</button>
			</div>
		{/if}

		<div class="toolbar">
			<div class="tool-group segmented" role="group" aria-label="Tool">
				<button type="button" aria-pressed={tool === 'pen'} onclick={() => (tool = 'pen')}>Pen</button>
				<button type="button" aria-pressed={tool === 'eraser'} onclick={() => (tool = 'eraser')}>Eraser</button>
			</div>

			<div class="tool-group colors" role="group" aria-label="Ink color">
				{#each CANVAS_COLORS as swatch (swatch.id)}
					<button
						type="button"
						class="swatch"
						aria-label={swatch.label}
						aria-pressed={tool === 'pen' && color === swatch.id}
						title={swatch.label}
						style:--swatch-color={isDark ? swatch.dark : swatch.light}
						onclick={() => {
							color = swatch.id;
							tool = 'pen';
						}}
					></button>
				{/each}
			</div>

			<div class="tool-group sizes" role="group" aria-label="Stroke size">
				{#each CANVAS_WIDTH_PRESETS as preset (preset)}
					<button
						type="button"
						class="size-btn"
						aria-label={`Stroke size ${preset}`}
						aria-pressed={strokeWidth === preset}
						onclick={() => (strokeWidth = preset)}
					>
						<span class="size-dot" style:width={`${preset * 2 + 2}px`} style:height={`${preset * 2 + 2}px`}></span>
					</button>
				{/each}
			</div>

			<div class="tool-group history">
				<button
					type="button"
					class="btn btn-ghost btn-sm"
					disabled={undoStack.length === 0}
					onclick={handleUndo}
				>
					Undo
				</button>
				<button
					type="button"
					class="btn btn-ghost btn-sm"
					disabled={redoStack.length === 0}
					onclick={handleRedo}
				>
					Redo
				</button>
			</div>
		</div>

		<div class="surface" class:eraser-cursor={tool === 'eraser'}>
			<canvas
				bind:this={canvasEl}
				class="canvas"
				tabindex="0"
				aria-label="Drawing area. Use mouse, touch, or stylus to draw."
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={finishPointer}
				onpointercancel={finishPointer}
			></canvas>
			{#if loaded && !hasStrokes && !activeStroke}
				<span class="canvas-placeholder" aria-hidden="true">Draw diagrams, equations, or rough work.</span>
			{/if}
		</div>

		{#if saveError}
			<div class="alert-error" role="alert">{saveError}</div>
		{/if}

		{#if hasStrokes || undoClear !== null || showLimitHint || dirty}
			<div class="canvas-foot">
				<div class="foot-meta">
					{#if showLimitHint}
						<span class="type-body-sm muted tabular-nums" class:over={byteCount > CANVAS_MAX_BYTES || strokes.length >= CANVAS_MAX_STROKES}>
							{strokes.length}/{CANVAS_MAX_STROKES} strokes · {formatCanvasBytes(byteCount)}
						</span>
					{/if}
					{#if undoClear !== null}
						<button type="button" class="btn btn-ghost btn-sm" onclick={handleUndoClear}>
							Undo clear
						</button>
					{/if}
				</div>
				<div class="foot-actions">
					{#if hasStrokes}
						<button type="button" class="btn btn-ghost btn-sm" onclick={handleClear}>
							Clear
						</button>
					{/if}
					{#if dirty}
						<button
							type="button"
							class="btn btn-secondary btn-sm"
							onclick={() => persist(courseId, workId, strokes, true)}
							disabled={saving}
						>
							{saving ? 'Saving…' : 'Save drawing'}
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</div>
{/if}

<style>
	.canvas-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.canvas-alert {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.tool-group {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
	}

	.history {
		margin-left: auto;
	}

	@media (max-width: 639px) {
		.history {
			margin-left: 0;
		}
	}

	.swatch {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		min-height: 30px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--radius-full);
		background: transparent;
		cursor: pointer;
	}

	.swatch::after {
		content: '';
		width: 20px;
		height: 20px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--swatch-color);
	}

	.swatch[aria-pressed='true'] {
		border-color: var(--color-primary);
		background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
	}

	.swatch[aria-pressed='true']::after {
		border-color: var(--color-on-surface);
	}

	.size-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		min-height: 30px;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		cursor: pointer;
	}

	.size-btn[aria-pressed='true'] {
		border-color: var(--color-primary);
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		color: var(--color-primary);
	}

	.size-dot {
		border-radius: var(--radius-full);
		background-color: currentColor;
	}

	@media (max-width: 767px), (pointer: coarse) {
		.tool-group {
			gap: var(--space-sm);
		}

		.segmented button {
			min-height: 44px;
		}

		.swatch {
			width: 44px;
			min-height: 44px;
		}

		.swatch::after {
			width: 24px;
			height: 24px;
		}

		.size-btn {
			width: 44px;
			min-height: 44px;
		}

		.canvas-wrap .btn {
			min-height: 44px;
		}
	}

	.surface {
		position: relative;
		width: 100%;
		aspect-ratio: 5 / 3;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-lowest);
		overflow: hidden;
	}

	:root[data-theme='dark'] .surface {
		background-color: var(--color-surface-container);
	}

	@media (prefers-color-scheme: dark) {
		:root:not([data-theme='light']) .surface {
			background-color: var(--color-surface-container);
		}
	}

	.canvas {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
		cursor: crosshair;
		user-select: none;
		-webkit-user-select: none;
	}

	.eraser-cursor .canvas {
		cursor: cell;
	}

	.canvas-placeholder {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--space-md);
		text-align: center;
		font-size: 14px;
		color: var(--color-on-surface-variant);
		pointer-events: none;
	}

	.canvas-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.foot-meta,
	.foot-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
	}

	.over {
		color: var(--color-error);
		font-weight: 600;
	}
</style>
