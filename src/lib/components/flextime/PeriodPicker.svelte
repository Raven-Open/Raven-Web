<script lang="ts">
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import {
		getMingaPeriodClasses,
		registerMingaClass,
		type MingaPeriod,
		type MingaPeriodClass
	} from '$lib/api/minga';
	import Modal from '$lib/components/Modal.svelte';
	import {
		classMeta,
		filterPeriodClasses,
		periodNotice,
		periodWhen,
		safeFlexImageUrl
	} from '$lib/flextime/helpers';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';

	interface Props {
		period: MingaPeriod;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onClose: () => void;
		/** Minga took the sign-up. */
		onRegistered: () => void;
		/** A sign-up failed, but Minga may still have taken it (a slow answer). */
		onFailed: () => void;
	}

	let { period, explain, onClose, onRegistered, onFailed }: Props = $props();

	let classes = $state<MingaPeriodClass[] | null>(null);
	let loadError = $state<string | null>(null);
	let error = $state<string | null>(null);
	let query = $state('');
	let onlyOpen = $state(false);
	/** The instance being signed up for. */
	let sending = $state<number | null>(null);
	let failedImages = $state<Record<string, true>>({});
	const uid = $props.id();

	const current = $derived(period.registration);
	const locked = $derived(!period.open || current?.locked === true);
	const shown = $derived(filterPeriodClasses(classes ?? [], query, onlyOpen));
	const subtitle = $derived.by(() => {
		const notice = periodNotice(period);
		const parts = [notice.text || periodWhen(period)];
		if (current) parts.push(`Registered in ${current.name}`);
		return parts.join(' · ');
	});

	async function load() {
		loadError = null;
		try {
			classes = (await getMingaPeriodClasses(period.period_id)).classes;
		} catch (err) {
			loadError = await explain(err, 'Could not load this period’s classes.');
		}
	}

	onMount(() => void load());

	async function register(c: MingaPeriodClass) {
		if (sending !== null) return;
		sending = c.instance_id;
		error = null;
		try {
			await registerMingaClass(period.period_id, c.instance_id);
			onRegistered();
		} catch (err) {
			error = await explain(err, 'Could not sign you up. Try again.');
			onFailed();
		} finally {
			sending = null;
		}
	}
</script>

<Modal title={period.title} {onClose}>
	<div class="stack">
		<p class="type-body-sm muted line">{subtitle}</p>
		{#if error}
			<div class="alert-error" role="alert">{error}</div>
		{/if}
		{#if loadError}
			<div class="alert-error" role="alert">{loadError}</div>
			<button type="button" class="btn btn-secondary btn-sm retry" onclick={load}>Try again</button>
		{:else if !classes}
			<p class="type-body-sm muted line" role="status">Loading classes…</p>
		{:else if classes.length === 0}
			<p class="type-body-sm muted line">Minga lists no classes for this period yet.</p>
		{:else}
			<div class="controls">
				<input class="input search-input" type="search" placeholder="Search classes or teachers" aria-label="Search classes" bind:value={query} />
				<div class="open-switch-wrap">
					<button
						id={`${uid}-only-open`}
						type="button"
						role="switch"
						aria-checked={onlyOpen}
						aria-label="Show open only"
						class="switch hit"
						class:on={onlyOpen}
						onclick={() => (onlyOpen = !onlyOpen)}
					>
						<span class="switch-knob" aria-hidden="true"></span>
					</button>
					<label for={`${uid}-only-open`} class="switch-label">Show open only</label>
				</div>
			</div>
			{#if shown.length === 0}
				<p class="type-body-sm muted line" role="status">
					{onlyOpen && !query.trim() ? 'No open classes left for this period.' : 'No class matches that.'}
				</p>
			{/if}
			<ul class="list">
				{#each shown as c (c.instance_id)}
					{@const mine = current?.activity_id === c.activity_id}
					{@const thumb = safeFlexImageUrl(c.image_url)}
					<li
						class={['row', (c.restricted || (c.full && !mine)) && 'off']}
						animate:flip={{ duration: flipDuration(200) }}
						in:fade={{ duration: fadeDuration(140) }}
					>
						{#if thumb && !failedImages[thumb]}
							<img
								class="thumb"
								src={thumb}
								alt=""
								width="44"
								height="44"
								loading="lazy"
								decoding="async"
								referrerpolicy="no-referrer"
								onerror={() => (failedImages[thumb] = true)}
							/>
						{/if}
						<div class="row-text">
							<span class="type-label">{c.name}</span>
							<span class="type-body-sm muted tabular-nums">
								{[classMeta(c), c.capacity ? `${c.registered}/${c.capacity} registered` : `${c.registered} registered`]
									.filter(Boolean)
									.join(' · ')}
							</span>
						</div>
						{#if mine}
							<span class="state-pill state-pill-on">Registered</span>
						{:else if c.restricted}
							<span class="state-pill">Restricted</span>
						{:else if c.full}
							<span class="state-pill">Full</span>
						{:else}
							<button
								type="button"
								class="btn btn-primary btn-sm"
								disabled={locked || sending !== null}
								onclick={() => register(c)}
							>
								{sending === c.instance_id ? 'Signing up…' : locked ? 'Locked' : current ? 'Switch' : 'Register'}
								<span class="sr-only">: {c.name}</span>
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Modal>

<style>
	.line {
		margin: 0;
	}

	.retry {
		align-self: flex-start;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
	}

	.search-input {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.open-switch-wrap {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 44px;
		flex-shrink: 0;
	}

	/* The switch is 24 px tall; this stretches its tap area to 44 px without changing the layout. */
	.hit {
		position: relative;
	}

	.hit::before {
		content: '';
		position: absolute;
		inset: -10px -4px;
	}

	.switch-label {
		font-size: 14px;
		font-weight: 500;
		color: var(--color-on-surface);
		cursor: pointer;
		white-space: nowrap;
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-sm) 12px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
	}

	.row.off {
		opacity: 0.7;
	}

	.row-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.thumb {
		flex-shrink: 0;
		width: 44px;
		aspect-ratio: 1;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
		object-fit: cover;
		background-color: var(--color-surface-container-low);
	}
</style>
