<script lang="ts">
	/** A password field with the show/hide eye. Every password input in the app uses it. */
	let {
		value = $bindable(''),
		id,
		autocomplete = 'off',
		disabled = false,
		required = false,
		placeholder,
		label,
		invalid = false,
		describedby,
		input = $bindable<HTMLInputElement | null>(null)
	}: {
		value?: string;
		id?: string;
		autocomplete?: HTMLInputElement['autocomplete'];
		disabled?: boolean;
		required?: boolean;
		placeholder?: string;
		/** Accessible name, for a field without a visible label. */
		label?: string;
		invalid?: boolean;
		describedby?: string;
		input?: HTMLInputElement | null;
	} = $props();

	let shown = $state(false);
</script>

<div class="pw-wrap">
	<input
		{id}
		bind:this={input}
		type={shown ? 'text' : 'password'}
		class="input pw-input"
		{autocomplete}
		{disabled}
		{required}
		{placeholder}
		aria-label={label}
		aria-invalid={invalid ? 'true' : undefined}
		aria-describedby={describedby}
		bind:value
	/>
	<button
		type="button"
		class="pw-eye"
		aria-pressed={shown}
		aria-label={shown ? 'Hide password' : 'Show password'}
		onclick={() => (shown = !shown)}
	>
		{#if shown}
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.66 3.74M1 1l22 22" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
				<circle cx="12" cy="12" r="3" />
			</svg>
		{/if}
	</button>
</div>

<style>
	.pw-wrap {
		position: relative;
		display: flex;
		align-items: center;
		width: 100%;
		min-width: 0;
		flex: 1;
	}

	.pw-input {
		padding-right: 42px;
	}

	.pw-eye {
		position: absolute;
		right: 4px;
		width: 36px;
		min-height: 36px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.pw-eye:hover {
		color: var(--color-on-surface);
	}
</style>
