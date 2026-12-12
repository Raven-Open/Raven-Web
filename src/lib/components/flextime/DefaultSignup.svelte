<script lang="ts">
	import { saveMingaDefault, type MingaActivity, type MingaDefault, type MingaPick } from '$lib/api/minga';
	import Modal from '$lib/components/Modal.svelte';
	import { chosenPicks, classMeta, isOversubscribed, menuValues } from '$lib/flextime/helpers';
	import ChoiceFields from './ChoiceFields.svelte';

	interface Props {
		saved: MingaDefault;
		activities: MingaActivity[];
		options: MingaPick[];
		placeholder: string;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onSaved: (value: MingaDefault) => void;
	}

	let { saved, activities, options, placeholder, explain, onSaved }: Props = $props();

	let open = $state(false);
	let values = $state(['', '', '']);
	let enabled = $state(true);
	let saving = $state(false);
	let note = $state('');
	let error = $state<string | null>(null);

	const primary = $derived(saved.picks[0]);
	const active = $derived(saved.enabled && saved.picks.length > 0);

	function warn(value: string): string {
		// The saved copy first: it's newer than the class list after a save.
		const first = [...saved.picks, ...activities].find((c) => String(c.activity_id) === value);
		return first && isOversubscribed(first)
			? 'More students want this than it holds, so it’s a lottery. Pre-registering a date goes first, and a backup is worth setting.'
			: '';
	}

	function show() {
		values = menuValues(saved.picks, 3);
		// Nothing saved yet: start with the switch on.
		enabled = saved.picks.length === 0 || saved.enabled;
		error = null;
		note = '';
		open = true;
	}

	function close() {
		if (!saving) open = false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		const picks = chosenPicks(values, options);
		error = enabled && picks.length === 0 ? 'Choose a first choice, or turn automatic sign-up off.' : null;
		if (error) return;
		saving = true;
		try {
			const value = await saveMingaDefault({ enabled, picks });
			onSaved(value);
			note = value.enabled ? 'Default saved.' : 'Saved. Automatic sign-up is off.';
			open = false;
		} catch (err) {
			error = await explain(err, 'Could not save your default. Try again.');
		} finally {
			saving = false;
		}
	}
</script>

<section class="card bar" aria-labelledby="default-h">
	<div class="text">
		<div class="head">
			<h2 id="default-h" class="type-subtitle">Default ACCESS setup</h2>
			<span class={['state-pill', active && 'state-pill-on']}>{active ? 'Auto-signup on' : 'Auto-signup off'}</span>
		</div>
		{#if active && warn(String(primary.activity_id))}
			<p class="type-body-sm warning">{warn(String(primary.activity_id))}</p>
		{/if}
		<p class="sr-only" role="status">{note}</p>
	</div>

	<div class="controls">
		<span class={['primary', 'type-body-sm', !primary && 'muted']}>
			{#if primary}
				{[primary.name, classMeta(primary)].filter(Boolean).join(' · ')}
			{:else}
				No default yet
			{/if}
		</span>
		<button type="button" class="btn btn-primary btn-sm" aria-haspopup="dialog" onclick={show}>
			{primary ? 'Edit' : 'Set default'}
		</button>
	</div>
</section>

{#if open}
	<Modal title="Default ACCESS setup" width="narrow" onClose={close}>
		<form id="default-form" class="stack" onsubmit={submit}>
			<p class="type-body-sm muted intro">Raven signs you up for this whenever registration opens.</p>
			<ChoiceFields
				idPrefix="default"
				labels={['First choice', 'Backup 1 (optional)', 'Backup 2 (optional)']}
				bind:values
				{options}
				{placeholder}
				warning={warn(values[0])}
			/>

			<div class="auto-row">
				<label for="default-auto" class="field-label">Sign me up automatically</label>
				<button
					id="default-auto"
					type="button"
					role="switch"
					aria-checked={enabled}
					aria-label="Sign me up automatically"
					class="switch"
					class:on={enabled}
					onclick={() => (enabled = !enabled)}
				>
					<span class="switch-knob" aria-hidden="true"></span>
				</button>
			</div>

			{#if error}
				<div class="alert-error" role="alert">{error}</div>
			{/if}
		</form>
		{#snippet footer()}
			<button type="button" class="btn btn-secondary" disabled={saving} onclick={close}>Cancel</button>
			<button type="submit" form="default-form" class="btn btn-primary" disabled={saving}>
				{saving ? 'Saving…' : 'Save default'}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	h2,
	p {
		margin: 0;
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.text {
		display: flex;
		flex: 1 1 260px;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.warning {
		color: var(--color-tertiary);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		min-width: 0;
	}

	@media (min-width: 640px) {
		.controls {
			width: auto;
			justify-content: flex-start;
		}
	}

	.primary {
		min-width: 0;
		padding: 7px 12px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		overflow-wrap: anywhere;
	}

	.intro {
		margin: 0;
	}

	.auto-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: 12px var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.auto-row label {
		cursor: pointer;
	}

	.auto-row .switch {
		flex-shrink: 0;
	}
</style>
