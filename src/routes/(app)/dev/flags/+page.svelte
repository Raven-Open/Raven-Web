<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { ApiError } from '$lib/api/client';
	import {
		FLAG_NOTE_MAX,
		GROUP_NAME_MAX,
		createDevFlagGroup,
		deleteDevFlagGroup,
		getDevFlagGroups,
		getDevFlags,
		getDevUsers,
		setDevFlag,
		updateDevFlagGroup,
		type ActiveFlags,
		type DevFlag,
		type DevFlagGroup,
		type DevUser
	} from '$lib/api/dev';
	import {
		audienceOf,
		blockedReason,
		byName,
		dependenciesOf,
		draftOf,
		isDirty,
		needsVariant,
		requirementText,
		sameMembers,
		withAudience,
		withSaved,
		withoutGroup,
		type FlagDraft
	} from '$lib/dev/flagDrafts';
	import { redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import type { FlagStage } from '$lib/generated/flags';
	import { authStore } from '$lib/stores/auth.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';

	const STAGES: { value: FlagStage; label: string }[] = [
		{ value: 'off', label: 'Off' },
		{ value: 'dev', label: 'Dev accounts' },
		{ value: 'all', label: 'Everyone' }
	];

	/** Above this many accounts the member checklist gets a search box. */
	const SEARCH_ABOVE = 6;

	let flags = $state<DevFlag[]>([]);
	let drafts = $state<Record<string, FlagDraft>>({});
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let savingName = $state<string | null>(null);
	let rowErrors = $state<Record<string, string>>({});
	let status = $state('');

	let groups = $state<DevFlagGroup[]>([]);
	let users = $state<DevUser[]>([]);
	/** Unsaved group names, checked members and search text, by group id. */
	let nameDrafts = $state<Record<string, string>>({});
	let memberDrafts = $state<Record<string, string[]>>({});
	let searches = $state<Record<string, string>>({});
	let groupErrors = $state<Record<string, string>>({});
	let newGroupName = $state('');
	let createError = $state<string | null>(null);
	let savingGroups = $state(false);
	let confirmingDelete = $state<string | null>(null);
	let groupStatus = $state('');

	const busy = $derived(savingName !== null || savingGroups);
	const isDev = $derived(authStore.user?.is_dev === true);

	/** A server from before groups (a rollback) has no such routes; the flags must still load. */
	function noneIfMissing(err: unknown): [] {
		if (err instanceof ApiError && err.status === 404) return [];
		throw err;
	}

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
			[flags, groups, users] = await Promise.all([
				getDevFlags(),
				getDevFlagGroups().catch(noneIfMissing),
				getDevUsers().catch(noneIfMissing)
			]);
			drafts = Object.fromEntries(flags.map((f) => [f.name, draftOf(f)]));
			nameDrafts = Object.fromEntries(groups.map((g) => [g.id, g.name]));
			memberDrafts = Object.fromEntries(groups.map((g) => [g.id, g.member_ids]));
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

	/** `hasFlag` and the palette follow the auth store, so a change shows at once, without a reload. */
	function applyActive(saved: ActiveFlags) {
		if (saved.active_flags) {
			authStore.patchUser({ flags: saved.active_flags, flag_variants: saved.active_flag_variants ?? {} });
		} else {
			// An older server doesn't send them back.
			void authStore.refreshMe().catch(() => {});
		}
	}

	async function save(flag: DevFlag) {
		const draft = drafts[flag.name];
		if (!draft || busy) return;
		if (needsVariant(flag, draft)) {
			document.getElementById(`variant-${flag.name}`)?.focus();
			return;
		}
		savingName = flag.name;
		status = '';
		rowErrors = { ...rowErrors, [flag.name]: '' };
		try {
			const saved = await setDevFlag(flag.name, draft);
			flags = withSaved(flags, saved);
			drafts[saved.name] = draftOf(saved);
			status = `${saved.name} saved.`;
			applyActive(saved);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			rowErrors = { ...rowErrors, [flag.name]: userError(err, "Couldn't save this flag. Try again.") };
		} finally {
			savingName = null;
		}
	}

	function membersText(count: number): string {
		return count === 1 ? '1 member' : `${count} members`;
	}

	/** The accounts a group's checklist shows: all, or those matching its search. */
	function matching(groupId: string): DevUser[] {
		const query = (searches[groupId] ?? '').trim().toLowerCase();
		return query ? users.filter((u) => u.email.toLowerCase().includes(query)) : users;
	}

	function toggleMember(groupId: string, userId: string, checked: boolean) {
		const others = (memberDrafts[groupId] ?? []).filter((id) => id !== userId);
		memberDrafts[groupId] = checked ? [...others, userId] : others;
	}

	/** Runs one group change; a failure is shown on that group. */
	async function changeGroup(id: string, failure: string, change: () => Promise<void>) {
		if (busy) return;
		savingGroups = true;
		groupStatus = '';
		groupErrors = { ...groupErrors, [id]: '' };
		try {
			await change();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			groupErrors = { ...groupErrors, [id]: userError(err, failure) };
		} finally {
			savingGroups = false;
		}
	}

	async function createGroup() {
		const name = newGroupName.trim();
		if (!name || busy) return;
		savingGroups = true;
		groupStatus = '';
		createError = null;
		try {
			const group = await createDevFlagGroup(name);
			groups = byName([...groups, group]);
			nameDrafts[group.id] = group.name;
			memberDrafts[group.id] = group.member_ids;
			newGroupName = '';
			groupStatus = `${group.name} created.`;
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			createError = userError(err, "Couldn't create the group. Try again.");
		} finally {
			savingGroups = false;
		}
	}

	function renameGroup(group: DevFlagGroup) {
		return changeGroup(group.id, "Couldn't rename this group. Try again.", async () => {
			const saved = await updateDevFlagGroup(group.id, { name: nameDrafts[group.id].trim() });
			groups = byName(groups.map((g) => (g.id === group.id ? saved.group : g)));
			nameDrafts[group.id] = saved.group.name;
			applyActive(saved);
			groupStatus = `${saved.group.name} saved.`;
		});
	}

	function saveMembers(group: DevFlagGroup) {
		return changeGroup(group.id, "Couldn't save the members. Try again.", async () => {
			const saved = await updateDevFlagGroup(group.id, { member_ids: memberDrafts[group.id] });
			groups = groups.map((g) => (g.id === group.id ? saved.group : g));
			memberDrafts[group.id] = saved.group.member_ids;
			applyActive(saved);
			groupStatus = `${saved.group.name} saved.`;
		});
	}

	/** The confirm replaces the trigger, so focus moves into it (Cancel, the safe choice) and back out. */
	async function askDelete(group: DevFlagGroup) {
		confirmingDelete = group.id;
		await tick();
		document.getElementById(`cancel-delete-${group.id}`)?.focus();
	}

	async function cancelDelete(group: DevFlagGroup) {
		confirmingDelete = null;
		await tick();
		document.getElementById(`delete-${group.id}`)?.focus();
	}

	function deleteGroup(group: DevFlagGroup) {
		return changeGroup(group.id, "Couldn't delete this group. Try again.", async () => {
			const active = await deleteDevFlagGroup(group.id);
			groups = groups.filter((g) => g.id !== group.id);
			flags = flags.map((f) => withoutGroup(f, group.id));
			for (const [name, draft] of Object.entries(drafts)) drafts[name] = withoutGroup(draft, group.id);
			confirmingDelete = null;
			applyActive(active);
			groupStatus = `${group.name} deleted.`;
			await tick();
			document.getElementById('groups-h')?.focus();
		});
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
					{@const draft = drafts[flag.name] ?? draftOf(flag)}
					{@const variantMissing = needsVariant(flag, draft)}
					{@const requires = requirementText(dependenciesOf(flag.name))}
					{@const blocked = blockedReason(flag, authStore.user, groups)}
					<li class="flag">
						<form
							class="stack"
							onsubmit={(e) => {
								e.preventDefault();
								void save(flag);
							}}
						>
							<div class="flag-head">
								<h2 class="flag-name">{flag.name}</h2>
								{#if requires}
									<p class="field-hint">{requires}</p>
								{/if}
								{#if blocked}
									<p class="field-hint">Currently off for you because {blocked}.</p>
								{/if}
							</div>
							<div class="field">
								<label class="field-label" for="audience-{flag.name}">Audience</label>
								<select
									id="audience-{flag.name}"
									class="select"
									value={audienceOf(draft)}
									onchange={(e) => (drafts[flag.name] = withAudience(draft, e.currentTarget.value))}
								>
									{#each STAGES as s (s.value)}
										<option value="stage:{s.value}">{s.label}</option>
									{/each}
									{#if groups.length > 0}
										<optgroup label="User groups">
											{#each groups as g (g.id)}
												<option value="group:{g.id}">{g.name} ({membersText(g.member_ids.length)})</option>
											{/each}
										</optgroup>
									{/if}
								</select>
							</div>
							{#if flag.variants.length > 0}
								<div class="field">
									<label class="field-label" for="variant-{flag.name}">Variant</label>
									<select
										id="variant-{flag.name}"
										class="select"
										value={draft.variant}
										aria-invalid={variantMissing ? 'true' : undefined}
										aria-describedby={variantMissing ? `variant-error-${flag.name}` : undefined}
										onchange={(e) => (drafts[flag.name] = { ...draft, variant: e.currentTarget.value })}
									>
										<option value="">Choose a variant</option>
										{#each flag.variants as v (v)}
											<option value={v}>{v}</option>
										{/each}
									</select>
									{#if variantMissing}
										<p id="variant-error-{flag.name}" class="field-error">Choose a variant to turn this flag on.</p>
									{/if}
								</div>
							{/if}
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
									disabled={busy || !isDirty(flag, draft)}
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

		<section class="groups" aria-labelledby="groups-h">
			<h2 id="groups-h" class="type-title" tabindex="-1">User groups</h2>
			<ul class="flag-list card dev-card">
				<li class="flag">
					<form
						class="stack"
						onsubmit={(e) => {
							e.preventDefault();
							void createGroup();
						}}
					>
						<div class="field">
							<label class="field-label" for="new-group">New group name</label>
							<input
								id="new-group"
								class="input"
								type="text"
								autocomplete="off"
								maxlength={GROUP_NAME_MAX}
								bind:value={newGroupName}
							/>
						</div>
						{#if createError}
							<div class="alert-error" role="alert">{createError}</div>
						{/if}
						<div>
							<button type="submit" class="btn btn-dev" disabled={busy || !newGroupName.trim()}>Create group</button>
						</div>
					</form>
				</li>
				{#each groups as group (group.id)}
					{@const name = nameDrafts[group.id] ?? group.name}
					{@const members = memberDrafts[group.id] ?? group.member_ids}
					{@const targetedBy = flags.filter((f) => f.group_id === group.id).map((f) => f.name)}
					{@const shown = matching(group.id)}
					<li class="flag stack">
						<div class="flag-head">
							<h3 class="type-subtitle group-name">{group.name}</h3>
							<p class="field-hint tabular-nums">{membersText(group.member_ids.length)}</p>
						</div>

						<form
							class="rename"
							onsubmit={(e) => {
								e.preventDefault();
								void renameGroup(group);
							}}
						>
							<div class="field rename-field">
								<label class="field-label" for="name-{group.id}">Name</label>
								<input
									id="name-{group.id}"
									class="input"
									type="text"
									autocomplete="off"
									maxlength={GROUP_NAME_MAX}
									value={name}
									oninput={(e) => (nameDrafts[group.id] = e.currentTarget.value)}
								/>
							</div>
							<button
								type="submit"
								class="btn btn-dev"
								disabled={busy || !name.trim() || name.trim() === group.name}
							>
								Rename<span class="sr-only"> {group.name}</span>
							</button>
						</form>

						<fieldset class="members">
							<legend class="field-label">Members</legend>
							{#if users.length > SEARCH_ABOVE}
								<input
									class="input"
									type="search"
									autocomplete="off"
									placeholder="Search by email"
									aria-label="Search accounts for {group.name}"
									value={searches[group.id] ?? ''}
									oninput={(e) => (searches[group.id] = e.currentTarget.value)}
								/>
							{/if}
							{#if shown.length === 0}
								<p class="field-hint">No accounts match.</p>
							{:else}
								<div class="member-list">
									{#each shown as user (user.id)}
										<label class="check-row member">
											<input
												type="checkbox"
												checked={members.includes(user.id)}
												disabled={busy}
												onchange={(e) => toggleMember(group.id, user.id, e.currentTarget.checked)}
											/>
											<span class="member-email">{user.email}</span>
											{#if user.is_dev}
												<span class="badge">Dev</span>
											{/if}
										</label>
									{/each}
								</div>
							{/if}
						</fieldset>

						{#if groupErrors[group.id]}
							<div class="alert-error" role="alert">{groupErrors[group.id]}</div>
						{/if}

						{#if confirmingDelete === group.id}
							<div class="stack" role="group" aria-labelledby="delete-h-{group.id}">
								<p id="delete-h-{group.id}" class="confirm-text">
									Delete {group.name}?
									{#if targetedBy.length > 0}
										This turns off {targetedBy.join(', ')}.
									{/if}
								</p>
								<div class="group-actions">
									<button
										id="cancel-delete-{group.id}"
										type="button"
										class="btn btn-secondary"
										disabled={busy}
										onclick={() => cancelDelete(group)}
									>
										Cancel
									</button>
									<button type="button" class="btn btn-danger" disabled={busy} onclick={() => deleteGroup(group)}>
										Delete group
									</button>
								</div>
							</div>
						{:else}
							<div class="group-actions">
								<button
									type="button"
									class="btn btn-dev"
									disabled={busy || sameMembers(members, group.member_ids)}
									onclick={() => saveMembers(group)}
								>
									Save members
								</button>
								<button
									id="delete-{group.id}"
									type="button"
									class="btn btn-secondary"
									disabled={busy}
									onclick={() => askDelete(group)}
								>
									Delete group
								</button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="dev-status" role="status">{groupStatus}</p>
		</section>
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

	.flag-head {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.flag-name {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.select[aria-invalid='true'] {
		border-color: var(--color-error);
	}

	.field-error {
		margin: 0;
		font-size: 13px;
		line-height: 19px;
		color: var(--color-error);
	}

	.note {
		resize: vertical;
		font-family: inherit;
	}

	.groups {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
		margin-top: var(--space-md);
	}

	#groups-h {
		margin: 0;
	}

	/* Focused by script only, after its group's row is gone. */
	#groups-h:focus {
		outline: none;
	}

	.group-name {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.rename {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-sm);
	}

	.rename-field {
		flex: 1 1 200px;
		min-width: 0;
	}

	.members {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.member-list {
		max-height: 320px;
		/* Room for the focus ring, which the scroll box would cut off. */
		padding-inline: var(--space-xs);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.member {
		align-items: center;
	}

	.member input[type='checkbox'] {
		margin-top: 0;
	}

	.member-email {
		min-width: 0;
		font-size: 14px;
		line-height: 20px;
		overflow-wrap: anywhere;
	}

	.confirm-text {
		margin: 0;
		font-size: 14px;
		line-height: 20px;
		overflow-wrap: anywhere;
	}

	.group-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}
</style>
