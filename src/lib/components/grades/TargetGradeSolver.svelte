<script lang="ts">
	/**
	 * Target-grade solver (CHANGES.md #27): "I want a 90 → you need 84 on the final". Solves on top
	 * of the current what-if edits, but always with the real grade's check, so a mismatch with
	 * StudentVUE gives no precise answer (#1).
	 */
	import Select from '$lib/components/Select.svelte';
	import {
		solveTargetScore,
		type CalcAssignment,
		type CalcCategory,
		type CalcOptions,
		type GradeCheck,
		type TargetScoreResult,
		type TargetSpec
	} from '$lib/grades/calcs';
	import { assignmentTitle } from '$lib/format';
	import NumberFlow, { NumberFlowGroup } from '@number-flow/svelte';
	import { CELL_SPIN_TIMING, GRADE_OPACITY_TIMING, GRADE_TRANSFORM_TIMING } from '$lib/ui/numberFlow';
	import {
		canTryTarget,
		parseTargetInput,
		resolveLetterScale,
		targetLetterChips,
		targetMessage,
		type TryTarget
	} from './helpers';

	interface Props {
		categories: CalcCategory[];
		/** The assignments to solve against: real ones with the current what-if edits applied. */
		assignments: CalcAssignment[];
		options: CalcOptions;
		/** The real grade's check (never the hypothetical one). */
		check: GradeCheck;
		/** Ids of what-if additions, listed apart from real assignments. */
		addedIds: Set<string>;
		onTry: (t: TryTarget) => void;
	}

	let { categories, assignments, options, check, addedIds, onTry }: Props = $props();

	const NEW = '__new__';
	const uid = $props.id();

	let open = $state(false);
	let targetRaw = $state('');
	let pick = $state(NEW);
	let newCategory = $state('');
	let newPossibleRaw = $state('100');

	$effect(() => {
		if (!categories.some((c) => c.id === newCategory)) newCategory = categories[0]?.id ?? '';
	});
	$effect(() => {
		if (pick !== NEW && !assignments.some((a) => a.id === pick)) pick = NEW;
	});

	const counted = $derived(assignments.filter((a) => a.isForGrading));
	const ungraded = $derived(counted.filter((a) => a.pointsEarned === null && !addedIds.has(a.id)));
	const graded = $derived(counted.filter((a) => a.pointsEarned !== null && !addedIds.has(a.id)));
	const added = $derived(counted.filter((a) => addedIds.has(a.id)));

	const letterScale = $derived(resolveLetterScale(options.markScale));
	const letterChips = $derived(targetLetterChips(options.markScale));
	const targetPercent = $derived(parseTargetInput(targetRaw, options.markScale));
	const newPossible = $derived.by(() => {
		const n = Number(newPossibleRaw.trim());
		return newPossibleRaw.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
	});
	const targetError = $derived(
		targetRaw.trim() !== '' && targetPercent === null
			? letterChips.length > 0
				? 'Enter a percent like 90, or a letter like A-.'
				: 'Enter a percent like 90.'
			: null
	);
	const targetDescribedBy = $derived(
		[targetError ? `${uid}-target-err` : '', letterScale.assumed ? `${uid}-scale-note` : '']
			.filter(Boolean)
			.join(' ') || undefined
	);
	const possibleError = $derived(
		pick === NEW && newPossibleRaw.trim() !== '' && newPossible === null ? 'Enter points above 0.' : null
	);

	const spec = $derived.by<TargetSpec | null>(() => {
		if (pick !== NEW) return { assignmentId: pick };
		if (newPossible === null) return null;
		return { categoryId: newCategory || null, possible: newPossible };
	});

	const result = $derived.by<TargetScoreResult | null>(() => {
		if (targetPercent === null || spec === null) return null;
		return solveTargetScore({ categories, assignments, options, check, target: spec, targetPercent });
	});

	const pickedName = $derived(
		pick === NEW ? 'a new assignment' : assignmentTitle(assignments.find((a) => a.id === pick)?.name)
	);
	const categoryName = $derived(
		pick === NEW ? (categories.find((c) => c.id === newCategory)?.name ?? null) : null
	);
	const message = $derived(
		result && targetPercent !== null
			? targetMessage(result, { targetPercent, assignmentName: pickedName, categoryName })
			: ''
	);

	function tryIt() {
		if (!result || !canTryTarget(result) || result.requiredPoints === null) return;
		if (pick === NEW) {
			onTry({ kind: 'new', categoryId: newCategory || null, earned: result.requiredPoints, possible: result.maxPoints });
		} else {
			onTry({ kind: 'existing', id: pick, earned: result.requiredPoints, possible: result.maxPoints });
		}
	}
</script>

<section class="solver" aria-labelledby={`${uid}-toggle`}>
	<button
		type="button"
		id={`${uid}-toggle`}
		class="solver-toggle"
		aria-expanded={open}
		aria-controls={`${uid}-panel`}
		onclick={() => (open = !open)}
	>
		<span>What do I need?</span>
		<svg class="chev" class:open viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M6 9l6 6 6-6" />
		</svg>
	</button>

	<div id={`${uid}-panel`} class="panel" hidden={!open}>
		<div class="fields">
			<div class="field wide target-field">
				<label class="field-label" for={`${uid}-target`}>Target grade</label>
				<div class="target-row">
					<input
						id={`${uid}-target`}
						class="input target-input"
						type="text"
						inputmode="text"
						autocomplete="off"
						placeholder={letterChips.length > 0 ? '90 or A-' : '90'}
						aria-invalid={targetError ? 'true' : undefined}
						aria-describedby={targetDescribedBy}
						bind:value={targetRaw}
					/>
					{#if letterChips.length > 0}
						<div class="letters" role="group" aria-label="Target letter grades">
							{#each letterChips as chip (chip.letter)}
								<button
									type="button"
									class="btn btn-secondary btn-sm letter-chip tabular-nums"
									aria-pressed={targetRaw.trim().toUpperCase() === chip.letter}
									onclick={() => (targetRaw = chip.letter)}
								>
									{chip.label}
								</button>
							{/each}
						</div>
					{/if}
				</div>
				{#if letterScale.assumed}
					<p id={`${uid}-scale-note`} class="field-hint">Standard scale assumed.</p>
				{/if}
				{#if targetError}
					<p id={`${uid}-target-err`} class="field-error type-body-sm">{targetError}</p>
				{/if}
			</div>

			<div class="field wide">
				<label class="field-label" for={`${uid}-on`}>On</label>
				<Select
					id={`${uid}-on`}
					bind:value={pick}
					options={[{ value: NEW, label: 'A new assignment' }]}
					groups={[
						...(ungraded.length > 0
							? [{ label: 'Not graded yet', options: ungraded.map((a) => ({ value: a.id, label: assignmentTitle(a.name) })) }]
							: []),
						...(added.length > 0
							? [{ label: 'Hypothetical', options: added.map((a) => ({ value: a.id, label: assignmentTitle(a.name) })) }]
							: []),
						...(graded.length > 0
							? [{ label: 'Graded', options: graded.map((a) => ({ value: a.id, label: assignmentTitle(a.name) })) }]
							: [])
					]}
				/>
			</div>

			{#if pick === NEW}
				{#if categories.length > 0}
					<div class="field wide">
						<label class="field-label" for={`${uid}-cat`}>Category</label>
						<Select
							id={`${uid}-cat`}
							bind:value={newCategory}
							options={categories.map((c) => ({ value: c.id, label: c.name }))}
						/>
					</div>
				{/if}
				<div class="field">
					<label class="field-label" for={`${uid}-max`}>Points possible</label>
					<input
						id={`${uid}-max`}
						class="input tabular-nums"
						type="text"
						inputmode="decimal"
						autocomplete="off"
						aria-invalid={possibleError ? 'true' : undefined}
						aria-describedby={possibleError ? `${uid}-max-err` : undefined}
						bind:value={newPossibleRaw}
					/>
					{#if possibleError}
						<p id={`${uid}-max-err`} class="field-error type-body-sm">{possibleError}</p>
					{/if}
				</div>
			{/if}
		</div>

		<div class="answer" role="status" aria-live="polite">
			{#if message}
				<div class="answer-copy">
					{#if result?.status === 'needed' && result.requiredPoints !== null && result.requiredPercent !== null}
						<p class="answer-score tabular-nums">
							<NumberFlowGroup>
								<NumberFlow
									value={result.requiredPoints}
									format={{ maximumFractionDigits: 2 }}
									suffix={` / ${result.maxPoints} (`}
									spinTiming={CELL_SPIN_TIMING}
									transformTiming={GRADE_TRANSFORM_TIMING}
									opacityTiming={GRADE_OPACITY_TIMING}
								/>
								<NumberFlow
									value={result.requiredPercent / 100}
									format={{ style: 'percent', maximumFractionDigits: 2 }}
									suffix=")"
									spinTiming={CELL_SPIN_TIMING}
									transformTiming={GRADE_TRANSFORM_TIMING}
									opacityTiming={GRADE_OPACITY_TIMING}
								/>
							</NumberFlowGroup>
						</p>
					{/if}
					<p class="answer-text tabular-nums" class:muted={result?.status === 'uncertain' || result?.status === 'unavailable'}>
						{message}
					</p>
				</div>
				{#if canTryTarget(result)}
					<button type="button" class="btn btn-secondary btn-sm" onclick={tryIt}>Try in what-if</button>
				{/if}
			{/if}
		</div>
	</div>
</section>

<style>
	.target-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.target-input {
		flex: 1 1 8rem;
		max-width: 10rem;
	}

	.letters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
	}

	.letter-chip {
		min-width: 44px;
		min-height: 44px;
		white-space: nowrap;
	}

	.solver {
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-surface);
	}

	.solver-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-height: 48px;
		padding: 0 var(--space-md);
		border: none;
		border-radius: var(--radius-lg);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		font-size: 14px;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}

	.solver-toggle:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.solver-toggle:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.chev.open {
		transform: rotate(180deg);
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: 0 var(--space-md) var(--space-md);
	}

	.panel[hidden] {
		display: none;
	}

	.fields {
		display: grid;
		gap: var(--space-md);
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.field.wide {
		grid-column: 1 / -1;
	}

	@media (min-width: 768px) {
		.fields {
			grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) minmax(0, 1fr);
		}

		.field.wide {
			grid-column: auto;
		}

		.field.target-field {
			grid-column: 1 / -1;
		}
	}

	.field-error {
		margin: 0;
		color: var(--color-error);
	}

	.answer-copy {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.answer-score {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 700;
		color: var(--color-on-surface);
	}

	.answer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
	}

	.answer-text {
		margin: 0;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.5;
		max-width: 65ch;
	}

	@media (max-width: 639px) {
		.input {
			font-size: 16px;
		}
	}
</style>
