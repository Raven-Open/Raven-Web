<script lang="ts">
	import type { MingaPick } from '$lib/api/minga';
	import Select from '$lib/components/Select.svelte';

	interface Props {
		idPrefix: string;
		/** One menu per label: the first choice, then its backups. */
		labels: string[];
		values: string[];
		options: MingaPick[];
		/** Shown in an empty menu, e.g. "Loading classes…". */
		placeholder: string;
		/** Something to know about the first choice. */
		warning?: string;
	}

	let { idPrefix, labels, values = $bindable(), options, placeholder, warning = '' }: Props = $props();

	/** A class can only be chosen once. */
	function optionsFor(index: number): MingaPick[] {
		return options.filter((o) => {
			const at = values.indexOf(String(o.activity_id));
			return at === -1 || at === index;
		});
	}

	function onChange() {
		// Backups mean nothing without a first choice.
		if (!values[0]) values = values.map(() => '');
	}
</script>

{#each labels as label, i (label)}
	<div class="field">
		<label class="field-label" for={`${idPrefix}-${i}`}>{label}</label>
		<Select
			id={`${idPrefix}-${i}`}
			bind:value={values[i]}
			placeholder={i === 0 || options.length === 0 ? placeholder : 'No backup'}
			options={optionsFor(i).map((o) => ({
				value: String(o.activity_id),
				label: `${o.name}${o.teacher ? ` · ${o.teacher}` : ''}`
			}))}
			onchange={onChange}
			disabled={options.length === 0 || (i > 0 && !values[0])}
			ariaDescribedby={i === 0 && warning ? `${idPrefix}-warning` : undefined}
		/>
		{#if i === 0}
			<p id={`${idPrefix}-warning`} class="warning tabular-nums" role="status">{warning}</p>
		{/if}
	</div>
{/each}

<style>
	.warning {
		margin: 0;
		padding: var(--space-sm) var(--space-compact);
		border: 1px solid var(--color-warn);
		border-radius: var(--radius-md);
		background-color: var(--color-warn-bg);
		color: var(--color-warn);
		font-size: 13px;
		line-height: 18px;
	}

	.warning:empty {
		display: none;
	}
</style>
