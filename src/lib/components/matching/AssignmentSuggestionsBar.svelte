<script lang="ts">
	import { tick } from 'svelte';
	import type { AssignmentSuggestionDto } from '$lib/api/matching';
	import { formatDate, formatDateTime } from '$lib/format';
	import { assignmentPairKey, pointsLabel, reasonLabel, suggestionName } from './helpers';

	interface Props {
		suggestions: AssignmentSuggestionDto[];
		/** Should drop the suggestion from `suggestions` on success, and throw on failure. */
		onConfirm: (s: AssignmentSuggestionDto) => Promise<void> | void;
		onReject: (s: AssignmentSuggestionDto) => Promise<void> | void;
		/** `assignmentPairKey(s)` of the pair being saved, if the parent tracks it. */
		busyKey?: string | null;
		/** Which side the student is looking at; the other side is listed second. */
		context?: 'sv' | 'gc';
	}

	let { suggestions, onConfirm, onReject, busyKey = null, context = 'sv' }: Props = $props();

	const uid = $props.id();
	let pending = $state<string | null>(null);
	let failedKey = $state<string | null>(null);
	let failure = $state('');
	let status = $state('');
	let listEl = $state<HTMLUListElement | null>(null);

	const busy = $derived(busyKey ?? pending);

	function sides(s: AssignmentSuggestionDto) {
		const sv = {
			source: 'StudentVUE',
			title: s.sv_name,
			meta: [pointsLabel(s.sv_points_possible), s.sv_due_date ? `Due ${formatDate(s.sv_due_date)}` : '']
		};
		const gc = {
			source: 'Classroom',
			title: s.gc_title,
			meta: [pointsLabel(s.gc_max_points), s.gc_due_at ? `Due ${formatDateTime(s.gc_due_at)}` : '']
		};
		return context === 'gc' ? [gc, sv] : [sv, gc];
	}

	async function run(s: AssignmentSuggestionDto, index: number, confirm: boolean, trigger: HTMLElement) {
		if (busy !== null) return;
		const key = assignmentPairKey(s);
		pending = key;
		failedKey = null;
		status = 'Saving…';
		try {
			await (confirm ? onConfirm(s) : onReject(s));
			status = confirm ? `Matched ${suggestionName(s)}.` : `Won’t match ${suggestionName(s)}.`;
		} catch (err) {
			status = '';
			failedKey = key;
			failure = err instanceof Error && err.message ? err.message : 'Couldn’t save that. Try again.';
		} finally {
			pending = null;
		}
		await tick();
		if (trigger.isConnected) {
			trigger.focus();
			return;
		}
		// The row is gone: keep keyboard users in the list. If that was the last one, the parent
		// decides where focus goes.
		const next = listEl?.querySelectorAll<HTMLButtonElement>('button[data-confirm]');
		next?.[Math.min(index, next.length - 1)]?.focus();
	}
</script>

<p class="sr-only" role="status">{status}</p>

{#if suggestions.length > 0}
	<section class="bar" aria-labelledby={`${uid}-h`}>
		<h2 id={`${uid}-h`} class="type-label heading">
			{suggestions.length === 1 ? 'Possible match' : `${suggestions.length} possible matches`}
		</h2>
		<ul bind:this={listEl}>
			{#each suggestions as s, i (assignmentPairKey(s))}
				{@const key = assignmentPairKey(s)}
				<li>
					<div class="pair">
						{#each sides(s) as side, n (side.source)}
							{#if n === 1}<span class="joint" aria-hidden="true">↔</span>{/if}
							<div class="side">
								<p class="title">{side.title}</p>
								<p class="type-body-sm muted meta tabular-nums">
									{[side.source, ...side.meta].filter(Boolean).join(' · ')}
								</p>
							</div>
						{/each}
					</div>
					<div class="foot">
						{#if s.reasons.length > 0}
							<ul class="reasons" aria-label="Why these match">
								{#each s.reasons as reason (reason)}
									<li class="badge">{reasonLabel(reason)}</li>
								{/each}
							</ul>
						{/if}
						<div class="actions">
							<button
								type="button"
								class="btn btn-ghost btn-sm"
								disabled={busy !== null}
								onclick={(e) => run(s, i, false, e.currentTarget)}
							>
								Not a match<span class="sr-only">: {suggestionName(s)}</span>
							</button>
							<button
								type="button"
								class="btn btn-primary btn-sm"
								data-confirm
								disabled={busy !== null}
								aria-busy={busy === key}
								onclick={(e) => run(s, i, true, e.currentTarget)}
							>
								Confirm<span class="sr-only"> match: {suggestionName(s)}</span>
							</button>
						</div>
					</div>
					{#if failedKey === key}
						<div class="alert-error" role="alert">{failure}</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.bar {
		container-type: inline-size;
		min-width: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.heading {
		margin: 0;
		padding: 10px 14px;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.bar > ul > li {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: 12px 14px;
	}

	.bar > ul > li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-sm);
	}

	.side {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.title,
	.meta {
		margin: 0;
	}

	.title {
		font-weight: 600;
	}

	.joint {
		display: none;
		color: var(--color-on-surface-variant);
	}

	@container (min-width: 520px) {
		.pair {
			grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
			align-items: center;
			gap: var(--space-md);
		}

		.joint {
			display: inline;
		}
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.reasons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
	}

	.reasons .badge {
		white-space: normal;
		overflow-wrap: anywhere;
		font-weight: 500;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
		margin-left: auto;
	}
</style>
