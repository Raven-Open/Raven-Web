<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ApiError } from '$lib/api/client';
	import { FLAG_NOTE_MAX, getDevFlags, setDevFlag, type DevFlag } from '$lib/api/dev';
	import { isDirty, withSaved, type FlagDraft } from '$lib/dev/flagDrafts';
	import { redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import type { FlagStage } from '$lib/generated/flags';
	import { authStore } from '$lib/stores/auth.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';

	const STAGES: { value: FlagStage; label: string }[] = [
		{ value: 'off', label: 'Off' },
		{ value: 'dev', label: 'Dev accounts' },
		{ value: 'all', label: 'Everyone' }
	];

	let flags = $state<DevFlag[]>([]);
	let drafts = $state<Record<string, FlagDraft>>({});
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let savingName = $state<string | null>(null);
	let rowErrors = $state<Record<string, string>>({});
	let status = $state('');

	const isDev = $derived(authStore.user?.is_dev === true);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const user = authStore.user ?? (await authStore.refreshMe());
			if (!user) return; // refreshMe wiped the session; the layout sends them to log in
			if (user.is_dev !== true) {
				await goto('/settings', { replaceState: true });
				return;
			}
			flags = await getDevFlags();
			drafts = Object.fromEntries(flags.map((f) => [f.name, { stage: f.stage, note: f.note }]));
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 403) {
				await goto('/settings', { replaceState: true });
				return;
			}
			loadError = userError(err, "Couldn't load the flags. Check your connection, then try again.");
		} finally {
			loading = false;
		}
	}

	onMount(load);

	async function save(flag: DevFlag) {
		const draft = drafts[flag.name];
		if (!draft || savingName) return;
		savingName = flag.name;
		status = '';
		rowErrors = { ...rowErrors, [flag.name]: '' };
		try {
			const saved = await setDevFlag(flag.name, draft);
			flags = withSaved(flags, saved);
			drafts[saved.name] = { stage: saved.stage, note: saved.note };
			status = `${saved.name} saved.`;
			// `hasFlag` reads the last /auth/me, so pick up the change for this account.
			void authStore.refreshMe().catch(() => {});
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			rowErrors = { ...rowErrors, [flag.name]: userError(err, "Couldn't save this flag. Try again.") };
		} finally {
			savingName = null;
		}
	}
</script>

<svelte:head>
	<title>Feature flags — Raven</title>
</svelte:head>

<div class="stack">
	<header class="page-header">
		<h1 class="type-title">Feature flags</h1>
	</header>

	{#if loading}
		<Skeleton variant="row" count={2} label="Loading flags" />
	{:else if loadError}
		<div class="alert-error" role="alert">{loadError}</div>
		<div>
			<button type="button" class="btn btn-dev" onclick={load}>Try again</button>
		</div>
	{:else if isDev}
		{#if flags.length === 0}
			<p class="muted">No flags are defined.</p>
		{:else}
			<ul class="flag-list card dev-card">
				{#each flags as flag (flag.name)}
					{@const draft = drafts[flag.name] ?? { stage: flag.stage, note: flag.note }}
					<li class="flag">
						<form
							class="stack"
							onsubmit={(e) => {
								e.preventDefault();
								void save(flag);
							}}
						>
							<h2 class="flag-name">{flag.name}</h2>
							<div class="field">
								<label class="field-label" for="stage-{flag.name}">Stage</label>
								<select
									id="stage-{flag.name}"
									class="select"
									value={draft.stage}
									onchange={(e) => (drafts[flag.name] = { ...draft, stage: e.currentTarget.value as FlagStage })}
								>
									{#each STAGES as s (s.value)}
										<option value={s.value}>{s.label}</option>
									{/each}
								</select>
							</div>
							<div class="field">
								<label class="field-label" for="note-{flag.name}">Note</label>
								<textarea
									id="note-{flag.name}"
									class="input note"
									rows="2"
									maxlength={FLAG_NOTE_MAX}
									value={draft.note}
									oninput={(e) => (drafts[flag.name] = { ...draft, note: e.currentTarget.value })}
								></textarea>
							</div>
							{#if rowErrors[flag.name]}
								<div class="alert-error" role="alert">{rowErrors[flag.name]}</div>
							{/if}
							<div>
								<button
									type="submit"
									class="btn btn-dev"
									disabled={savingName !== null || !isDirty(flag, draft)}
								>
									Save changes
								</button>
							</div>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="dev-status" role="status">{status}</p>
	{/if}
</div>

<style>
	.flag-list {
		list-style: none;
		margin: 0;
		padding: 0;
		max-width: 640px;
	}

	.flag {
		padding: var(--space-md);
	}

	.flag + .flag {
		border-top: 1px solid var(--color-outline-variant);
	}

	.flag-name {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.note {
		resize: vertical;
		font-family: inherit;
	}
</style>
