<script lang="ts">
	import { saveMingaDefault, type MingaActivity, type MingaDefault, type MingaPick } from '$lib/api/minga';
	import { chosenPicks, isOversubscribed, menuValues } from '$lib/flextime/helpers';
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

	let values = $state(['', '', '']);
	let enabled = $state(true);
	let saving = $state(false);
	let note = $state('');
	let error = $state<string | null>(null);

	$effect(() => {
		values = menuValues(saved.picks, 3);
		// Nothing saved yet: start with the switch on.
		enabled = saved.picks.length === 0 || saved.enabled;
	});

	const active = $derived(saved.enabled && saved.picks.length > 0);

	const warning = $derived.by(() => {
		// The saved copy first: it's newer than the class list after a save.
		const first = [...saved.picks, ...activities].find((c) => String(c.activity_id) === values[0]);
		return first && isOversubscribed(first)
			? 'More students want this than it holds, so it’s a lottery. Pre-registering a date goes first, and a backup is worth setting.'
			: '';
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		const picks = chosenPicks(values, options);
		note = '';
		error = enabled && picks.length === 0 ? 'Choose a first choice, or turn automatic sign-up off.' : null;
		if (error) return;
		saving = true;
		try {
			const value = await saveMingaDefault({ enabled, picks });
			onSaved(value);
			note = value.enabled ? 'Default saved.' : 'Saved. Automatic sign-up is off.';
		} catch (err) {
			error = await explain(err, 'Could not save your default. Try again.');
		} finally {
			saving = false;
		}
	}
</script>

<section class="card stack" aria-labelledby="default-h">
	<div>
		<div class="head">
			<h2 id="default-h" class="type-title">Default sign-up</h2>
			<span class={['state-pill', active && 'state-pill-on']}>{active ? 'On' : 'Off'}</span>
		</div>
		<p class="field-hint intro">Raven signs you up for this whenever registration opens.</p>
	</div>

	<form class="stack" onsubmit={submit}>
		<ChoiceFields
			idPrefix="default"
			labels={['First choice', 'Backup 1 (optional)', 'Backup 2 (optional)']}
			bind:values
			{options}
			{placeholder}
			{warning}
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

		<div class="form-actions">
			<p class="field-hint form-note" role="status">{note}</p>
			<button type="submit" class="btn btn-primary" disabled={saving}>
				{saving ? 'Saving…' : 'Save default'}
			</button>
		</div>
	</form>
</section>

<style>
	h2 {
		margin: 0;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.intro {
		margin: 4px 0 0;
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
