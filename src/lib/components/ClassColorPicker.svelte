<script lang="ts">
	import {
		CLASS_COLOR_OPTIONS,
		defaultClassColorId,
		isClassColorId,
		type ClassColorId
	} from '$lib/styles/classColors';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';

	interface Props {
		courseId: string;
		courseName: string;
		/** Optional callback after a color change finishes saving. */
		onChange?: (colorId: ClassColorId | null) => void;
	}

	let { courseId, courseName, onChange }: Props = $props();

	let error = $state<string | null>(null);
	let groupEl = $state<HTMLDivElement | null>(null);

	const rawOverride = $derived(privacyStore.classColors[courseId]);
	const hasOverride = $derived(isClassColorId(rawOverride));
	const defaultId = $derived(defaultClassColorId(courseName));
	const activeId = $derived<ClassColorId>(isClassColorId(rawOverride) ? rawOverride : defaultId);
	const defaultLabel = $derived(
		CLASS_COLOR_OPTIONS.find((o) => o.id === defaultId)?.label ?? 'Slate'
	);
	const activeLabel = $derived(
		CLASS_COLOR_OPTIONS.find((o) => o.id === activeId)?.label ?? defaultLabel
	);

	async function pick(colorId: ClassColorId | null) {
		error = null;
		try {
			await privacyStore.setClassColor(courseId, colorId);
			onChange?.(colorId);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			error = errorMessage(err, 'Could not save class color. Try again.');
		}
	}

	function onKeydown(event: KeyboardEvent, index: number) {
		const count = CLASS_COLOR_OPTIONS.length;
		let next = -1;
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
			next = (index + 1) % count;
		} else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
			next = (index - 1 + count) % count;
		} else if (event.key === 'Home') {
			next = 0;
		} else if (event.key === 'End') {
			next = count - 1;
		}
		if (next < 0) return;
		event.preventDefault();
		const targetId = CLASS_COLOR_OPTIONS[next].id;
		const buttons = groupEl?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
		buttons?.[next]?.focus();
		void pick(targetId);
	}
</script>

<div class="picker">
	<div
		bind:this={groupEl}
		class="swatches"
		role="radiogroup"
		aria-label={`Class color for ${courseName}`}
	>
		{#each CLASS_COLOR_OPTIONS as option, index (option.id)}
			{@const selected = activeId === option.id}
			{@const isDefault = option.id === defaultId}
			<button
				type="button"
				role="radio"
				class={['swatch', selected && 'selected']}
				aria-checked={selected}
				aria-label={isDefault ? `${option.label} (default)` : option.label}
				title={isDefault ? `${option.label} (default)` : option.label}
				tabindex={selected ? 0 : -1}
				style:--swatch={option.cssVar}
				onclick={() => pick(option.id)}
				onkeydown={(e) => onKeydown(e, index)}
			>
				<span class="dot">
					{#if selected}
						<svg
							viewBox="0 0 24 24"
							width="16"
							height="16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M5 12.5 9.5 17 19 7.5" />
						</svg>
					{/if}
				</span>
			</button>
		{/each}
	</div>

	<div class="footer">
		<span class="type-body-sm muted">
			{#if hasOverride}
				{activeLabel}
			{:else}
				Default ({defaultLabel})
			{/if}
		</span>
		<button
			type="button"
			class="btn btn-secondary btn-sm reset-btn"
			disabled={!hasOverride}
			onclick={() => pick(null)}
		>
			Reset color
		</button>
	</div>

	{#if error}
		<div class="alert-error" role="alert">{error}</div>
	{/if}
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.swatches {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--space-sm);
	}

	@media (min-width: 480px) {
		.swatches {
			grid-template-columns: repeat(8, minmax(0, 1fr));
		}
	}

	.swatch {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--radius-full);
		background: transparent;
		cursor: pointer;
		transition: transform var(--duration-state) var(--ease-state), border-color var(--duration-state) var(--ease-state);
	}

	.swatch:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.swatch.selected {
		border-color: var(--swatch);
	}

	.swatch:active {
		transform: scale(var(--press-scale));
	}

	.dot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: var(--radius-full);
		background-color: var(--swatch);
		color: var(--color-background);
		transition: transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.swatch:hover .dot {
			transform: scale(1.08);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.swatch {
			transition-property: border-color;
		}

		.swatch:active,
		.swatch:hover .dot {
			transform: none;
		}

		.dot {
			transition: none;
		}
	}

	.footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.reset-btn {
		min-height: 44px;
		padding-inline: var(--space-compact);
	}

	@media (min-width: 768px) {
		.reset-btn {
			min-height: 36px;
		}
	}
</style>
