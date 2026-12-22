<script lang="ts">
	import { onMount } from 'svelte';
	import {
		getMingaPeriodClasses,
		registerMingaClass,
		type MingaPeriod,
		type MingaPeriodClass
	} from '$lib/api/minga';
	import Modal from '$lib/components/Modal.svelte';
	import { filterPeriodClasses, periodNotice, periodWhen } from '$lib/flextime/helpers';
	import ClassPicker, { type ClassPickerItem } from './ClassPicker.svelte';

	interface Props {
		period: MingaPeriod;
		/** The message to show for a failed request, or null if the page handled it. */
		explain: (err: unknown, fallback: string) => Promise<string | null>;
		onClose: () => void;
		/** Minga took the sign-up. Passes the chosen class so the page can show it immediately. */
		onRegistered: (chosen: MingaPeriodClass) => void;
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
	const uid = $props.id();

	const current = $derived(period.registration);
	const locked = $derived(!period.open || current?.locked === true);
	const shown = $derived(filterPeriodClasses(classes ?? [], query, onlyOpen));
	const pickerItems = $derived<ClassPickerItem[]>(
		shown.map((c) => {
			const mine = current?.activity_id === c.activity_id;
			return {
				key: c.instance_id,
				activity_id: c.activity_id,
				name: c.name,
				teacher: c.teacher,
				location: c.location,
				image_url: c.image_url,
				metaSuffix: c.capacity ? `${c.registered}/${c.capacity} registered` : `${c.registered} registered`,
				state: mine ? 'registered' : c.restricted ? 'restricted' : c.full ? 'full' : undefined,
				muted: c.restricted || (c.full && !mine),
				disabled: locked || sending !== null,
				actionLabel: sending === c.instance_id ? 'Signing up…' : locked ? 'Locked' : current ? 'Switch' : 'Register',
				ariaSuffix: `: ${c.name}`
			};
		})
	);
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

	async function register(item: ClassPickerItem) {
		if (sending !== null || !classes) return;
		const chosen = classes.find((c) => c.instance_id === item.key);
		if (!chosen) return;
		sending = chosen.instance_id;
		error = null;
		try {
			await registerMingaClass(period.period_id, chosen.instance_id);
			onRegistered(chosen);
		} catch (err) {
			error = await explain(err, 'Could not sign you up. Try again.');
			onFailed();
		} finally {
			sending = null;
		}
	}
</script>

<Modal title={period.title} dismissible={sending === null} {onClose}>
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
			<ClassPicker
				mode="register"
				animateList={true}
				items={pickerItems}
				bind:query
				emptyText={onlyOpen && !query.trim() ? 'No open classes left for this period.' : 'No class matches that.'}
				onSelect={register}
			>
				{#snippet toolbarEnd()}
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
				{/snippet}
			</ClassPicker>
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
</style>
