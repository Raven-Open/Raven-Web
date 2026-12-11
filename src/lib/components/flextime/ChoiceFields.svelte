<script lang="ts">
	import type { MingaPick } from '$lib/api/minga';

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
		<select
			id={`${idPrefix}-${i}`}
			class="select"
			bind:value={values[i]}
			onchange={onChange}
			disabled={options.length === 0 || (i > 0 && !values[0])}
			aria-describedby={i === 0 && warning ? `${idPrefix}-warning` : undefined}
		>
			<option value="">{i === 0 || options.length === 0 ? placeholder : 'No backup'}</option>
			{#each optionsFor(i) as o (o.activity_id)}
				<option value={String(o.activity_id)}>{o.name}{o.teacher ? ` · ${o.teacher}` : ''}</option>
			{/each}
		</select>
		{#if i === 0}
			<p id={`${idPrefix}-warning`} class="warning" role="status">{warning}</p>
		{/if}
	</div>
{/each}

<style>
	.warning {
		margin: 0;
		padding: 8px 12px;
		border: 1px solid var(--color-tertiary);
		border-radius: var(--radius-md);
		color: var(--color-tertiary);
		font-size: 13px;
		line-height: 18px;
	}

	.warning:empty {
		display: none;
	}
</style>
