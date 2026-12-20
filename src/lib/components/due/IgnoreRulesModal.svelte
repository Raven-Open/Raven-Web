<script lang="ts">
	import type { DueIgnorePatternDto, IgnorePatternMode, SuggestedPatternDto } from '$lib/api/ignores';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import {
		filterActiveRules,
		filterSuggestedPatterns,
		formatIgnoreModeLabel
	} from '$lib/due/ignored';
	import { authStore } from '$lib/stores/auth.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';

	interface Props {
		open?: boolean;
		onClose: () => void;
		courseId?: string;
		suggestions?: readonly SuggestedPatternDto[];
		courseNames?: ReadonlyMap<string, string> | Record<string, string>;
		onChanged?: () => void;
	}

	let {
		open = true,
		onClose,
		courseId,
		suggestions = [],
		courseNames,
		onChanged
	}: Props = $props();

	let modal = $state<{ close: () => void } | undefined>();
	let busyKeys = $state<Set<string>>(new Set());

	export function close() {
		modal?.close();
	}

	$effect(() => {
		if (!open) return;
		ignoredDueStore.syncUser(authStore.user?.id ?? null);
	});

	const resolvedCourseNames = $derived.by(() => {
		const map = new Map<string, string>();
		for (const course of studentVueStore.courses) {
			if (course.id && course.name) {
				map.set(course.id, course.name);
				for (const linked of course.linked_course_ids ?? []) {
					if (linked && !map.has(linked)) map.set(linked, course.name);
				}
			}
		}
		for (const s of suggestions) {
			if (s.course_id && s.class_name) {
				map.set(s.course_id, s.class_name);
			}
		}
		if (courseNames instanceof Map) {
			for (const [id, name] of courseNames.entries()) {
				if (id && name) map.set(id, name);
			}
		} else if (courseNames) {
			for (const [id, name] of Object.entries(courseNames)) {
				if (id && name) map.set(id, name);
			}
		}
		return map;
	});

	function classNameFor(id: string): string | null {
		return resolvedCourseNames.get(id) ?? null;
	}

	const scopedCourseName = $derived(courseId ? classNameFor(courseId) : null);
	const subtitle = $derived(
		scopedCourseName
			? `${scopedCourseName} · Automatic rules never hide StudentVUE Missing flags.`
			: 'Hide repeated Classroom assignments. Automatic rules never hide StudentVUE Missing flags (you can still ignore individual items).'
	);

	const activeRules = $derived(filterActiveRules(ignoredDueStore.patterns, courseId));
	const suggestedRules = $derived(
		filterSuggestedPatterns(suggestions, ignoredDueStore.patterns, courseId)
	);
	const badge = $derived(activeRules.length > 0 ? `${activeRules.length} active` : undefined);
	const showInitialLoading = $derived(
		!ignoredDueStore.loaded &&
			ignoredDueStore.loading &&
			activeRules.length === 0 &&
			suggestedRules.length === 0
	);

	function withBusy(key: string, task: () => Promise<void>) {
		if (busyKeys.has(key)) return;
		const next = new Set(busyKeys);
		next.add(key);
		busyKeys = next;
		void task().finally(() => {
			const done = new Set(busyKeys);
			done.delete(key);
			busyKeys = done;
		});
	}

	function handleModeChange(rule: DueIgnorePatternDto, mode: IgnorePatternMode) {
		if (rule.mode === mode) return;
		withBusy(`rule:${rule.id}`, async () => {
			const saved = await ignoredDueStore.savePatternRule(
				rule.course_id,
				rule.pattern_sig,
				mode,
				rule.display_label
			);
			if (saved) onChanged?.();
		});
	}

	function handleRemove(rule: DueIgnorePatternDto) {
		withBusy(`rule:${rule.id}`, async () => {
			const ok = await ignoredDueStore.removePatternRule(rule.id);
			if (ok) onChanged?.();
		});
	}

	function handleAdd(suggestion: SuggestedPatternDto) {
		const key = `sug:${suggestion.course_id}:${suggestion.pattern_sig}`;
		withBusy(key, async () => {
			const saved = await ignoredDueStore.savePatternRule(
				suggestion.course_id,
				suggestion.pattern_sig,
				suggestion.suggested_mode,
				suggestion.display_label
			);
			if (saved) onChanged?.();
		});
	}
</script>

{#if open}
	<Modal bind:this={modal} title="Ignore rules" {subtitle} {badge} {onClose} width="wide">
		<div class="rules-modal">
			{#if showInitialLoading}
				<Skeleton variant="row" count={2} label="Loading ignore rules" />
			{:else if activeRules.length === 0 && suggestedRules.length === 0}
				<EmptyState
					message="No ignore rules yet"
					detail={courseId
						? 'Repeated assignments in this class will show up here as suggestions.'
						: 'Repeated Classroom assignments will show up here as suggestions.'}
				/>
			{:else}
				{#if activeRules.length > 0}
					<section class="rules-section" aria-labelledby="ignore-active-heading">
						<h3 id="ignore-active-heading" class="section-heading">Active rules</h3>
						<ul class="rules-list">
							{#each activeRules as rule (rule.id)}
								{@const clsName = !courseId ? classNameFor(rule.course_id) : null}
								{@const hasMatchCount = typeof rule.match_count === 'number' && Number.isFinite(rule.match_count)}
								{@const dotColor = resolveClassColorVar(
									rule.course_id,
									clsName ?? rule.course_id,
									privacyStore.classColors
								)}
								{@const busy = busyKeys.has(`rule:${rule.id}`)}
								<li class="rule-row">
									<div class="rule-head">
										<div class="rule-title-block">
											<span class="rule-label">{rule.display_label}</span>
											{#if clsName || hasMatchCount}
												<div class="suggestion-meta">
													{#if clsName}
														<span class="rule-class">
															<span class="class-dot" style:background-color={dotColor} aria-hidden="true"></span>
															<span>{clsName}</span>
														</span>
													{/if}
													{#if clsName && hasMatchCount}
														<span aria-hidden="true">·</span>
													{/if}
													{#if hasMatchCount}
														<span class="tabular-nums">
															{rule.match_count} {rule.match_count === 1 ? 'item' : 'items'}
														</span>
													{/if}
												</div>
											{/if}
										</div>
										<button
											type="button"
											class="btn btn-ghost btn-sm remove-btn"
											disabled={busy}
											aria-label={`Remove rule ${rule.display_label}`}
											onclick={() => handleRemove(rule)}
										>
											Remove
										</button>
									</div>

									<div
										class="mode-switch"
										role="group"
										aria-label={`Ignore mode for ${rule.display_label}`}
									>
										<button
											type="button"
											class="mode-btn"
											aria-pressed={rule.mode === 'past_due'}
											disabled={busy}
											onclick={() => handleModeChange(rule, 'past_due')}
										>
											Ignore once past due
										</button>
										<button
											type="button"
											class="mode-btn"
											aria-pressed={rule.mode === 'always'}
											disabled={busy}
											onclick={() => handleModeChange(rule, 'always')}
										>
											Always hide
										</button>
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if suggestedRules.length > 0}
					<section class="rules-section" aria-labelledby="ignore-suggested-heading">
						<h3 id="ignore-suggested-heading" class="section-heading">Suggested patterns</h3>
						<ul class="rules-list">
							{#each suggestedRules as suggestion (`${suggestion.course_id}:${suggestion.pattern_sig}`)}
								{@const clsName = !courseId ? suggestion.class_name || classNameFor(suggestion.course_id) : null}
								{@const dotColor = resolveClassColorVar(
									suggestion.course_id,
									clsName ?? suggestion.class_name ?? suggestion.course_id,
									privacyStore.classColors
								)}
								{@const examples = suggestion.examples.slice(0, 2)}
								{@const busy = busyKeys.has(`sug:${suggestion.course_id}:${suggestion.pattern_sig}`)}
								<li class="rule-row">
									<div class="suggestion-row">
										<div class="rule-title-block">
											<span class="rule-label">{suggestion.display_label}</span>
											<div class="suggestion-meta">
												{#if clsName}
													<span class="rule-class">
														<span class="class-dot" style:background-color={dotColor} aria-hidden="true"></span>
														<span>{clsName}</span>
													</span>
													<span aria-hidden="true">·</span>
												{/if}
												<span class="tabular-nums">
													{suggestion.match_count} {suggestion.match_count === 1 ? 'item' : 'items'}
												</span>
												<span aria-hidden="true">·</span>
												<span>{formatIgnoreModeLabel(suggestion.suggested_mode)}</span>
											</div>
											{#if examples.length > 0}
												<p class="examples">
													{examples.join(' · ')}
												</p>
											{/if}
										</div>

										<button
											type="button"
											class="btn btn-secondary btn-sm add-btn"
											disabled={busy}
											aria-label={`Add ignore rule ${suggestion.display_label}`}
											onclick={() => handleAdd(suggestion)}
										>
											Add
										</button>
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/if}
		</div>

		{#snippet footer(requestClose)}
			<button type="button" class="btn btn-secondary done-btn" onclick={requestClose}>Done</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.rules-modal {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	.rules-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.section-heading {
		margin: 0;
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--color-on-surface);
	}

	.rules-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.rule-row {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-compact) 0;
		border-bottom: 1px solid var(--color-outline-variant);
		min-width: 0;
	}

	.rule-head,
	.suggestion-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
	}

	.rule-title-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
		flex: 1 1 0%;
	}

	.rule-label {
		font-size: 14px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--color-on-surface);
		overflow-wrap: anywhere;
	}

	.rule-class {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
		min-width: 0;
	}

	.class-dot {
		width: 8px;
		min-height: 8px;
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.suggestion-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
		font-size: 12px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.examples {
		margin: 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--color-on-surface-variant);
		max-width: 65ch;
		overflow-wrap: anywhere;
	}

	.mode-switch {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		max-width: 420px;
	}

	.mode-btn {
		min-height: 44px;
		padding: var(--space-xs) var(--space-sm);
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		line-height: 1.25;
		text-align: center;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	.mode-btn[aria-pressed='true'] {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font-weight: 600;
	}

	@media (hover: hover) and (pointer: fine) {
		.mode-btn[aria-pressed='false']:hover:not(:disabled) {
			color: var(--color-on-surface);
			background-color: var(--color-surface-container-high);
		}
	}

	.mode-btn:active:not(:disabled) {
		transform: scale(var(--press-scale));
	}

	.mode-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.mode-btn:disabled,
	.remove-btn:disabled,
	.add-btn:disabled {
		opacity: 0.6;
		cursor: default;
	}

	.remove-btn,
	.add-btn,
	.done-btn {
		min-height: 44px;
		padding-inline: var(--space-compact);
		flex-shrink: 0;
		white-space: nowrap;
	}

	@media (max-width: 639px) {
		.rule-label {
			font-size: 16px;
		}

		.mode-switch {
			max-width: none;
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.mode-btn {
			transition: none;
		}

		.mode-btn:active:not(:disabled) {
			transform: none;
		}
	}
</style>
