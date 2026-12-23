<script lang="ts">
	import {
		SAMPLE_ASSIGNMENTS,
		SAMPLE_COURSE_TITLE,
		categoryLabelFor,
		evaluateSampleWhatIf,
		formatSampleDelta,
		formatSamplePercent,
		parseScoreInput
	} from './sampleData.ts';
	import type { HypotheticalEdit } from '$lib/grades/calcs';
	import { defaultClassColorId } from '$lib/styles/classColors';

	const sampleColorVar = `var(--color-class-${defaultClassColorId(SAMPLE_COURSE_TITLE)})`;

	// Draft input strings per assignment id (empty string means ungraded).
	const initialDrafts: Record<string, string> = Object.fromEntries(
		SAMPLE_ASSIGNMENTS.map((a) => [a.id, a.pointsEarned === null ? '' : String(a.pointsEarned)])
	);

	let drafts = $state<Record<string, string>>({ ...initialDrafts });
	let edits = $state<Record<string, HypotheticalEdit>>({});
	let blurOn = $state(false);
	let gradeRevealed = $state(false);

	const whatIf = $derived(evaluateSampleWhatIf(edits));
	const displayPercent = $derived(formatSamplePercent(whatIf.hypothetical.percent));
	const displayLetter = $derived(whatIf.hypothetical.letter ?? '');
	const realPercent = $derived(formatSamplePercent(whatIf.real.percent));
	const realLetter = $derived(whatIf.real.letter ?? '');
	const deltaText = $derived(whatIf.changed ? formatSampleDelta(whatIf.delta) : null);
	const crossedBoundary = $derived(
		whatIf.changed &&
			whatIf.real.letter !== null &&
			whatIf.hypothetical.letter !== null &&
			whatIf.hypothetical.letter !== whatIf.real.letter
	);
	const isGradeHidden = $derived(blurOn && !gradeRevealed);

	function handleInput(assignmentId: string, raw: string) {
		drafts[assignmentId] = raw;
		const base = SAMPLE_ASSIGNMENTS.find((a) => a.id === assignmentId);
		if (!base) return;

		const parsed = parseScoreInput(raw);
		const trimmed = raw.trim();

		// Invalid non-empty text keeps the previous calculation untouched until corrected.
		if (trimmed !== '' && parsed === null) return;

		const matchesBase = parsed === base.pointsEarned;
		if (matchesBase) {
			const next = { ...edits };
			delete next[assignmentId];
			edits = next;
		} else {
			edits = {
				...edits,
				[assignmentId]: { earned: parsed }
			};
		}
	}

	function handleBlur(assignmentId: string) {
		const raw = drafts[assignmentId] ?? '';
		const trimmed = raw.trim();
		if (trimmed !== '' && parseScoreInput(raw) === null) {
			const base = SAMPLE_ASSIGNMENTS.find((a) => a.id === assignmentId);
			const edited = edits[assignmentId]?.earned;
			const fallback = edited !== undefined ? edited : (base?.pointsEarned ?? null);
			drafts[assignmentId] = fallback === null ? '' : String(fallback);
		}
	}

	function resetAll() {
		drafts = { ...initialDrafts };
		edits = {};
	}

	function toggleBlur() {
		blurOn = !blurOn;
		if (blurOn) {
			gradeRevealed = false;
		}
	}
</script>

<section class="whatif-card" aria-label="Interactive sample grade calculator">
	<div class="card-head">
		<div class="course-id">
			<span class="class-dot" style:background-color={sampleColorVar} aria-hidden="true"></span>
			<div class="course-text">
				<p class="course-name">{SAMPLE_COURSE_TITLE}</p>
				<p class="course-meta">Sample · Tests 50%, Labs 30%, Homework 20%</p>
			</div>
		</div>
		<div class="head-controls">
			<button
				type="button"
				class="tool-btn"
				class:active={blurOn}
				aria-pressed={blurOn}
				onclick={toggleBlur}
			>
				Blur grades
			</button>
			<button
				type="button"
				class="tool-btn"
				disabled={!whatIf.changed}
				onclick={resetAll}
			>
				Reset
			</button>
		</div>
	</div>

	<div class="grade-summary">
		<div class="grade-main">
			{#if !blurOn}
				<span class="big-grade tabular-nums" aria-live="polite">
					{displayPercent}
					{#if displayLetter}
						<span class="big-letter">{displayLetter}</span>
					{/if}
				</span>
			{:else}
				<button
					type="button"
					class="grade-blur-btn big-grade tabular-nums"
					class:revealed={gradeRevealed}
					aria-expanded={gradeRevealed}
					aria-label={gradeRevealed
						? `${displayPercent} ${displayLetter}. Hide grade`
						: 'Reveal sample grade'}
					onclick={() => (gradeRevealed = !gradeRevealed)}
				>
					<span class="grade-blur-text" aria-hidden="true">
						{displayPercent}
						{#if displayLetter}
							<span class="big-letter">{displayLetter}</span>
						{/if}
					</span>
				</button>
			{/if}

			{#if whatIf.changed && !isGradeHidden}
				{#if crossedBoundary}
					<span class="boundary-note tabular-nums" aria-live="polite">
						{realLetter} → {displayLetter}{#if deltaText} · {deltaText}{/if}
					</span>
				{:else if deltaText}
					<span class="delta-note tabular-nums" aria-live="polite">
						{deltaText} from {realPercent}
					</span>
				{/if}
			{/if}
		</div>
		<p class="summary-hint">
			{#if blurOn && !gradeRevealed}
				Tap or click the blurred grade to reveal.
			{:else if whatIf.changed}
				What-if active. Real scores stay separate from edits.
			{:else}
				Type a score for Unit 5 Exam (try 47) to see the grade move.
			{/if}
		</p>
	</div>

	<ul class="assign-list">
		{#each SAMPLE_ASSIGNMENTS as item (item.id)}
			{@const isEdited = edits[item.id] !== undefined}
			{@const inputId = `sample-score-${item.id}`}
			<li class="assign-row" class:edited={isEdited}>
				<div class="assign-info">
					<label for={inputId} class="assign-name">{item.name}</label>
					<span class="assign-meta">
						{categoryLabelFor(item.categoryId)}{#if isEdited} · What-if{:else if item.pointsEarned === null} · Ungraded{/if}
					</span>
				</div>
				<div class="score-cell">
					{#if isGradeHidden && !isEdited}
						<span class="score-blur tabular-nums" aria-hidden="true">
							{item.pointsEarned === null ? '—' : item.pointsEarned} / {item.pointsPossible}
						</span>
						<span class="sr-only">Score hidden</span>
					{:else}
						<input
							id={inputId}
							type="text"
							inputmode="decimal"
							class="score-input tabular-nums"
							class:edited-input={isEdited}
							value={drafts[item.id]}
							placeholder="—"
							aria-label={`${item.name} score out of ${item.pointsPossible}`}
							oninput={(e) => handleInput(item.id, (e.currentTarget as HTMLInputElement).value)}
							onblur={() => handleBlur(item.id)}
						/>
						<span class="score-max tabular-nums">/ {item.pointsPossible}</span>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
</section>

<style>
	.whatif-card {
		width: 100%;
		min-width: 0;
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-none);
		overflow: hidden;
	}

	.card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-compact);
		padding: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.course-id {
		display: flex;
		align-items: center;
		gap: var(--space-compact);
		min-width: 0;
	}

	.course-text {
		min-width: 0;
	}

	.course-name {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--color-on-surface);
	}

	.course-meta {
		margin: 2px 0 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
	}

	.head-controls {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		flex-wrap: wrap;
	}

	.tool-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding: 0 var(--space-compact);
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline-variant);
		background-color: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		cursor: pointer;
		white-space: nowrap;
		transition:
			background-color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (min-width: 768px) and (pointer: fine) {
		.tool-btn {
			min-height: 36px;
		}
	}

	.tool-btn.active {
		background-color: var(--color-secondary-container);
		border-color: var(--color-primary);
		color: var(--color-on-secondary-container);
	}

	.tool-btn:active:not(:disabled) {
		transform: scale(var(--press-scale));
	}

	.tool-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	@media (prefers-reduced-motion: reduce) {
		.tool-btn:active:not(:disabled) {
			transform: none;
		}
	}

	@media (hover: hover) and (pointer: fine) {
		.tool-btn:hover:not(:disabled) {
			background-color: var(--color-surface-container);
			border-color: var(--color-outline);
		}
	}

	.grade-summary {
		padding: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
	}

	.grade-main {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-compact);
		min-height: 44px;
	}

	.big-grade {
		font-family: var(--font-display);
		font-size: 32px;
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.02em;
		color: var(--color-on-surface);
	}

	.big-letter {
		font-weight: 600;
		margin-left: var(--space-xs);
		color: var(--color-on-surface-variant);
	}

	.grade-blur-btn {
		position: relative;
		display: inline-block;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		text-align: left;
		cursor: pointer;
	}

	.grade-blur-text {
		display: inline-block;
		padding-inline: var(--space-xs);
		border-radius: var(--radius-sm);
		color: transparent;
		background-color: var(--color-surface-container-high);
		user-select: none;
		-webkit-user-select: none;
	}

	.grade-blur-text .big-letter {
		color: transparent;
	}

	.grade-blur-btn.revealed .grade-blur-text {
		color: var(--color-on-surface);
		background-color: transparent;
	}

	.grade-blur-btn.revealed .big-letter {
		color: var(--color-on-surface-variant);
	}

	.grade-blur-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.boundary-note {
		display: inline-flex;
		align-items: center;
		padding: var(--space-xs) var(--space-sm);
		border-radius: var(--radius-sm);
		background-color: var(--color-secondary-container);
		color: var(--color-on-secondary-container);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
	}

	.delta-note {
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.summary-hint {
		margin: var(--space-sm) 0 0;
		font-family: var(--font-sans);
		font-size: 13px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
	}

	.assign-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.assign-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-compact);
		min-height: 52px;
		padding: var(--space-sm) var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.assign-row:last-child {
		border-bottom: none;
	}

	.assign-row.edited {
		background-color: color-mix(in srgb, var(--color-secondary-container) 35%, transparent);
	}

	.assign-info {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.assign-name {
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 500;
		line-height: 1.3;
		color: var(--color-on-surface);
		overflow-wrap: anywhere;
	}

	.assign-meta {
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}

	.score-cell {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		flex-shrink: 0;
	}

	.score-input {
		width: 58px;
		min-height: 44px;
		padding: 0 var(--space-sm);
		border-radius: var(--radius-sm);
		border: 1px solid var(--color-outline);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 500;
		text-align: right;
		transition: border-color var(--duration-state) var(--ease-state);
	}

	:global(:root[data-theme='dark']) .score-input {
		background-color: var(--color-surface-container-low);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .score-input {
			background-color: var(--color-surface-container-low);
		}
	}

	@media (min-width: 768px) and (pointer: fine) {
		.score-input {
			min-height: 36px;
		}
	}

	.score-input.edited-input {
		border-color: var(--color-primary);
		font-weight: 600;
	}

	.score-input:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 1px;
		border-color: var(--color-primary);
	}

	.score-max {
		min-width: 34px;
		font-family: var(--font-sans);
		font-size: 13px;
		color: var(--color-on-surface-variant);
		text-align: left;
	}

	.score-blur {
		display: inline-block;
		min-width: 64px;
		padding: var(--space-xs) var(--space-sm);
		border-radius: var(--radius-sm);
		color: transparent;
		background-color: var(--color-surface-container-high);
		user-select: none;
		-webkit-user-select: none;
		text-align: right;
		font-size: 14px;
	}

	@media (max-width: 380px) {
		.card-head {
			align-items: flex-start;
		}

		.assign-row {
			padding-inline: var(--space-compact);
		}

		.score-input {
			width: 52px;
		}
	}
</style>
