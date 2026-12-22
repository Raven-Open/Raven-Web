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
		name,
		onblur,
		lockIcon = false,
		toggleName = 'password',
		ignoreManagers = false,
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
		name?: string;
		onblur?: () => void;
		/** A lock inside the left edge, as on the sign-in and sign-up forms. */
		lockIcon?: boolean;
		/** What the eye button says it shows or hides, e.g. "StudentVUE password". */
		toggleName?: string;
		/** Asks password managers to leave a field for another site's login alone. */
		ignoreManagers?: boolean;
		input?: HTMLInputElement | null;
	} = $props();

	let shown = $state(false);
</script>

<div class={lockIcon ? 'input-icon-wrap' : 'pw-wrap'}>
	{#if lockIcon}
		<span class="input-icon" aria-hidden="true">
			<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
				<rect x="4" y="11" width="16" height="10" rx="2" />
				<path d="M8 11V7a4 4 0 0 1 8 0v4" />
			</svg>
		</span>
	{/if}
	<input
		{id}
		{name}
		{onblur}
		data-1p-ignore={ignoreManagers ? true : undefined}
		data-lpignore={ignoreManagers ? 'true' : undefined}
		data-bwignore={ignoreManagers ? true : undefined}
		data-form-type={ignoreManagers ? 'other' : undefined}
		bind:this={input}
		type={shown ? 'text' : 'password'}
		class="input password-input"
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
		class="icon-end-btn"
		aria-pressed={shown}
		aria-label={`${shown ? 'Hide' : 'Show'} ${toggleName}`}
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
</style>
