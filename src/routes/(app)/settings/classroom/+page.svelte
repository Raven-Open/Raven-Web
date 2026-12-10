<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		connectClassroom,
		disconnectClassroom,
		fillClassroomScript,
		getClassroomStatus,
		inspectClassroomScript,
		refreshClassroomCourses,
		type ClassroomInspectResponse,
		type ClassroomStatus
	} from '$lib/api/classroom';
	import { ApiError } from '$lib/api/client';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';

	type Step = 1 | 2 | 3 | 4;

	const steps: { n: Step; title: string }[] = [
		{ n: 1, title: 'Create and share your script' },
		{ n: 2, title: 'Add Raven’s code' },
		{ n: 3, title: 'Deploy and allow access' },
		{ n: 4, title: 'Connect Raven' }
	];

	let status = $state<ClassroomStatus | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	let step = $state<Step>(1);
	let scriptInput = $state('');
	let scriptId = $state<string | null>(null);
	let inspected = $state<ClassroomInspectResponse | null>(null);
	let inspecting = $state(false);
	let inspectError = $state<string | null>(null);

	let filling = $state(false);
	let fillError = $state<string | null>(null);
	let connecting = $state(false);
	let connectError = $state<string | null>(null);
	let connectedCount = $state<number | null>(null);
	let refreshing = $state(false);
	let refreshError = $state<string | null>(null);

	let copied = $state('');
	let confirmingDisconnect = $state(false);
	let disconnecting = $state(false);
	let disconnectError = $state<string | null>(null);
	let notice = $state('');

	const email = $derived(status?.service_account_email ?? null);
	const connected = $derived(status?.connected === true);
	const scriptEditorUrl = $derived(
		scriptId ? `https://script.google.com/home/projects/${encodeURIComponent(scriptId)}/edit` : null
	);

	async function loadStatus() {
		loading = true;
		loadError = null;
		try {
			status = await getClassroomStatus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not check your Google Classroom connection.');
		} finally {
			loading = false;
		}
	}

	onMount(loadStatus);

	async function goTo(next: Step) {
		step = next;
		await tick();
		document.getElementById(`step-${next}-title`)?.focus();
	}

	async function copyEmail() {
		if (!email) return;
		try {
			await navigator.clipboard.writeText(email);
			copied = 'Copied the email address.';
		} catch {
			copied = 'Couldn’t copy automatically. Select the address and copy it.';
		}
	}

	function ownerLabel(info: ClassroomInspectResponse): string {
		if (info.owner_name && info.owner_email) {
			return `${info.owner_name} (${info.owner_email})`;
		}
		return info.owner_name ?? info.owner_email ?? 'Unknown Google account';
	}

	async function inspectScript(event?: SubmitEvent) {
		event?.preventDefault();
		const value = scriptInput.trim();
		if (!value || inspecting || filling) return;
		inspectError = null;
		inspecting = true;
		try {
			const res = await inspectClassroomScript(value);
			inspected = res;
			await tick();
			document.getElementById('inspect-confirm-title')?.focus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			inspected = null;
			inspectError = errorMessage(err, 'Raven couldn’t check that script.');
		} finally {
			inspecting = false;
		}
	}

	async function resetInspect() {
		inspected = null;
		inspectError = null;
		await tick();
		document.getElementById('script-link')?.focus();
	}

	async function confirmAndFill() {
		const value = inspected?.script_id ?? scriptInput.trim();
		if (!value || filling) return;
		fillError = null;
		filling = true;
		await goTo(2);
		try {
			const res = await fillClassroomScript(value);
			if (!res.filled) {
				fillError = 'Raven couldn’t add its code to that script.';
				return;
			}
			scriptId = res.script_id;
			inspected = null;
			await goTo(3);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			fillError = errorMessage(err, 'Raven couldn’t add its code to that script.');
		} finally {
			filling = false;
		}
	}

	async function connect() {
		if (!scriptId || connecting) return;
		connectError = null;
		connecting = true;
		try {
			const res = await connectClassroom(scriptId);
			if (!res.connected) {
				connectError = 'Raven couldn’t find your deployment yet.';
				return;
			}
			connectedCount = res.courses_count;
			status = {
				connected: true,
				service_account_email: status?.service_account_email ?? null,
				script_id_hint: status?.script_id_hint ?? null
			};
			// Pick up the imported classes and the new script hint, quietly.
			void studentVueStore.refresh().catch(() => {});
			void loadStatus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 429) {
				connectError = 'Too many tries. Wait a minute, then connect again.';
			} else if (err instanceof ApiError && err.code === 'deployment_too_recent') {
				// Retriable: nothing was changed, the same click works a few seconds later.
				connectError =
					'Your new deployment was created moments ago — wait a few seconds and click Connect again.';
			} else {
				connectError = errorMessage(err, 'Raven couldn’t connect to your script.');
			}
		} finally {
			connecting = false;
		}
	}

	async function refreshCourses() {
		if (refreshing) return;
		refreshing = true;
		refreshError = null;
		try {
			const res = await refreshClassroomCourses();
			connectedCount = res.courses_count;
			// Pick up new and dropped classes, quietly.
			void studentVueStore.refresh().catch(() => {});
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 429) {
				refreshError = 'Classes were just refreshed. Wait a minute, then try again.';
			} else {
				refreshError = errorMessage(err, 'Could not refresh your classes. Try again.');
			}
		} finally {
			refreshing = false;
		}
	}

	async function disconnect() {
		disconnecting = true;
		disconnectError = null;
		try {
			await disconnectClassroom();
			confirmingDisconnect = false;
			connectedCount = null;
			refreshError = null;
			scriptId = null;
			scriptInput = '';
			inspected = null;
			inspectError = null;
			step = 1;
			notice = 'Google Classroom is disconnected.';
			void studentVueStore.refresh().catch(() => {});
			await loadStatus();
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			disconnectError = errorMessage(err, 'Could not disconnect. Try again.');
		} finally {
			disconnecting = false;
		}
	}

	async function askDisconnect() {
		confirmingDisconnect = true;
		await tick();
		document.getElementById('disconnect-title')?.focus();
	}

	async function cancelDisconnect() {
		confirmingDisconnect = false;
		await tick();
		document.getElementById('disconnect-open')?.focus();
	}
</script>

<svelte:head>
	<title>Google Classroom — Raven</title>
</svelte:head>

<nav aria-label="Breadcrumb" class="crumbs">
	<ol>
		<li><a href="/settings" class="link">Settings</a></li>
		<li aria-current="page">Google Classroom</li>
	</ol>
</nav>

<div class="page-header">
	<div>
		<h1 class="type-headline">Google Classroom</h1>
		<p class="type-body page-sub">
			Raven reads your classes, classwork and announcements from Classroom. It never turns work in for you.
		</p>
	</div>
</div>

<div class="wizard stack">
	<p class="sr-only" role="status">{notice}</p>

	{#if loading && !status}
		<div class="card"><p class="type-body muted" role="status">Checking your connection…</p></div>
	{:else if loadError}
		<section class="card stack">
			<div class="alert-error" role="alert">{loadError}</div>
			<div class="actions">
				<button type="button" class="btn btn-primary" onclick={loadStatus} disabled={loading}>Try again</button>
			</div>
		</section>
	{:else if connected}
		<section class="card stack" aria-labelledby="connected-h">
			<div class="row">
				<h2 id="connected-h" class="type-title">Connected</h2>
				<span class="badge badge-primary">Connected</span>
			</div>
			{#if connectedCount !== null}
				<p class="type-body" role="status">
					Raven found <span class="tabular-nums">{connectedCount}</span>
					{connectedCount === 1 ? 'class' : 'classes'} in Google Classroom.
				</p>
			{:else}
				<p class="type-body muted" role="status">
					Raven is reading your Google Classroom through your own Apps Script. If your classes aren’t
					listed yet, use <strong>Refresh classes</strong>.
				</p>
			{/if}
			{#if refreshError}
				<div class="alert-error" role="alert">{refreshError}</div>
			{/if}
			{#if status?.script_id_hint}
				<dl class="summary">
					<div>
						<dt>Script</dt>
						<dd class="type-mono">{status.script_id_hint}</dd>
					</div>
				</dl>
			{/if}
			<div class="actions">
				<a href="/classes" class="btn btn-primary">Go to your classes</a>
				<button type="button" class="btn btn-secondary" onclick={refreshCourses} disabled={refreshing}>
					{refreshing ? 'Refreshing…' : 'Refresh classes'}
				</button>
				{#if !confirmingDisconnect}
					<button type="button" id="disconnect-open" class="btn btn-danger" onclick={askDisconnect}>
						Disconnect
					</button>
				{/if}
			</div>

			{#if confirmingDisconnect}
				<div class="confirm" role="group" aria-labelledby="disconnect-title">
					<h3 id="disconnect-title" class="type-subtitle" tabindex="-1">Disconnect Google Classroom?</h3>
					<p class="type-body muted">
						Raven will forget your script link and stop reading Google Classroom. Your StudentVUE grades and
						attendance aren't affected. You can connect again any time.
					</p>
					{#if disconnectError}
						<div class="alert-error" role="alert">{disconnectError}</div>
					{/if}
					<div class="actions">
						<button type="button" class="btn btn-danger" onclick={disconnect} disabled={disconnecting}>
							{disconnecting ? 'Disconnecting…' : 'Yes, disconnect'}
						</button>
						<button type="button" class="btn btn-secondary" onclick={cancelDisconnect} disabled={disconnecting}>
							Keep connected
						</button>
					</div>
				</div>
			{/if}
		</section>
	{:else}
		<p class="type-body muted intro">
			Setup takes about two minutes and happens once. You’ll make a small script in your own Google account, so Raven
			only ever sees what you allow.
		</p>

		<ol class="steps">
			{#each steps as s (s.n)}
				{@const state = s.n < step ? 'done' : s.n === step ? 'current' : 'todo'}
				<li class="step card" class:todo={state === 'todo'} class:done={state === 'done'} aria-current={state === 'current' ? 'step' : undefined}>
					<div class="step-head">
						<span class="num tabular-nums" aria-hidden="true">{s.n}</span>
						<h2 id={`step-${s.n}-title`} class="type-title" tabindex="-1">
							<span class="sr-only">Step {s.n} of 4: </span>{s.title}
						</h2>
						{#if state === 'done'}
							<span class="badge">Done</span>
						{/if}
					</div>

					{#if state === 'current' && s.n === 1}
						<div class="step-body stack">
							<ol class="how">
								<li>
									<a
										href="https://script.new"
										class="btn btn-secondary"
										target="_blank"
										rel="noopener noreferrer"
									>
										Open script.new<span class="sr-only"> (opens in a new tab)</span>
									</a>
									<p class="field-hint">This makes a blank Apps Script project in your Google account.</p>
								</li>
								<li>
									<p class="type-body">
										In the script editor, click <strong>Share</strong> and add this address as an
										<strong>Editor</strong>. This lets Raven put its code in your script.
									</p>
									{#if email}
										<div class="email-row">
											<code class="type-mono email" id="sa-email">{email}</code>
											<button type="button" class="btn btn-secondary btn-sm" onclick={copyEmail} aria-describedby="sa-email">
												Copy address
											</button>
										</div>
										<p class="field-hint" role="status">{copied}</p>
									{:else}
										<div class="alert-info" role="status">
											Google Classroom isn’t set up on this Raven server yet, so there’s no address to share with. Ask
											whoever runs Raven to finish setup, then come back.
										</div>
									{/if}
								</li>
								<li>
									<form class="stack" onsubmit={inspectScript}>
										<div class="field">
											<label class="field-label" for="script-link">Your script’s link or ID</label>
											<input
												id="script-link"
												class="input"
												type="text"
												inputmode="url"
												autocomplete="off"
												autocapitalize="off"
												spellcheck="false"
												placeholder="https://script.google.com/home/projects/…"
												bind:value={scriptInput}
												oninput={() => {
													inspected = null;
													inspectError = null;
												}}
												aria-describedby="script-link-hint"
											/>
											<p class="field-hint" id="script-link-hint">
												Copy it from the address bar while your script is open.
											</p>
										</div>
										{#if inspectError}
											<div class="alert-error" role="alert">{inspectError}</div>
										{/if}
										{#if !inspected}
											<div class="actions">
												<button type="submit" class="btn btn-primary" disabled={!email || !scriptInput.trim() || inspecting || filling}>
													{inspecting ? 'Checking script…' : 'Check script'}
												</button>
											</div>
										{/if}
									</form>
									{#if inspected}
										<div class="inspect-card stack" role="region" aria-labelledby="inspect-confirm-title">
											<h3 id="inspect-confirm-title" class="type-subtitle" tabindex="-1">Confirm this script</h3>
											<dl class="summary">
												<div>
													<dt>Script</dt>
													<dd>{inspected.name || 'Untitled project'}</dd>
												</div>
												<div>
													<dt>Google owner</dt>
													<dd>{ownerLabel(inspected)}</dd>
												</div>
											</dl>
											{#if !inspected.can_edit}
												<div class="alert-error" role="alert">
													Raven can view this script, but needs <strong>Editor</strong> access to add its code. Share it
													as <strong>Editor</strong> (not Viewer) with
													<span class="type-mono">{email ?? 'Raven’s address'}</span>, then check again.
												</div>
												<div class="actions">
													<button type="button" class="btn btn-primary" onclick={() => inspectScript()} disabled={inspecting}>
														{inspecting ? 'Checking…' : 'Re-check access'}
													</button>
													<button type="button" class="btn btn-secondary" onclick={resetInspect} disabled={inspecting}>
														Use a different link
													</button>
												</div>
											{:else}
												<div class="actions">
													<button type="button" class="btn btn-primary" onclick={confirmAndFill} disabled={filling}>
														Confirm account &amp; fill script
													</button>
													<button type="button" class="btn btn-secondary" onclick={resetInspect} disabled={filling}>
														Use a different link
													</button>
												</div>
											{/if}
										</div>
									{/if}
								</li>
							</ol>
						</div>
					{:else if state === 'current' && s.n === 2}
						<div class="step-body stack">
							{#if fillError}
								<div class="alert-error" role="alert">{fillError}</div>
								<ul class="checks">
									<li>
										The script is shared with <span class="type-mono">{email ?? 'Raven’s address'}</span> as
										<strong>Editor</strong>, not Viewer.
									</li>
									<li>It’s a new, blank script, with nothing you wrote in it.</li>
									<li>The link or ID is from the script that’s open in your browser.</li>
								</ul>
								<div class="actions">
									<button type="button" class="btn btn-primary" onclick={() => goTo(1)}>Back to step 1</button>
								</div>
							{:else}
								<p class="type-body muted" role="status">Raven is adding its code to your script…</p>
							{/if}
						</div>
					{:else if state === 'current' && s.n === 3}
						<div class="step-body stack">
							<ol class="how">
								<li>
									<p class="type-body">Raven’s code is in your script. Open it to deploy.</p>
									{#if scriptEditorUrl}
										<a
											href={scriptEditorUrl}
											class="btn btn-secondary"
											target="_blank"
											rel="noopener noreferrer"
										>
											Open your script<span class="sr-only"> (opens in a new tab)</span>
										</a>
									{/if}
								</li>
								<li class="type-body">
									Click <strong>Deploy</strong>, then <strong>New deployment</strong>. The settings are already filled in
									(Web app, run as you, anyone can open it). Click <strong>Deploy</strong>.
								</li>
								<li class="type-body">
									Google asks you to allow access. Raven only asks to <strong>read</strong> your Classroom. If Google shows
									a “hasn’t verified this app” warning, click <strong>Advanced</strong>, then <strong>Continue</strong>,
									then allow.
								</li>
							</ol>
							<div class="actions">
								<button type="button" class="btn btn-primary" onclick={() => goTo(4)}>I’ve deployed it</button>
							</div>
						</div>
					{:else if state === 'current' && s.n === 4}
						<div class="step-body stack">
							<p class="type-body">
								Raven finds your deployment, checks that it’s running Raven’s code, and imports your classes.
							</p>
							{#if connectError}
								<div class="alert-error" role="alert">{connectError}</div>
								<p class="field-hint">
									If Raven can’t find it, make sure you finished <strong>Deploy → New deployment</strong> and allowed access
									in step 3.
								</p>
							{/if}
							<div class="actions">
								<button type="button" class="btn btn-primary" onclick={connect} disabled={connecting}>
									{connecting ? 'Connecting…' : 'Connect Google Classroom'}
								</button>
								<button type="button" class="btn btn-secondary" onclick={() => goTo(3)} disabled={connecting}>
									Back to step 3
								</button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.crumbs ol {
		list-style: none;
		margin: 0 0 var(--space-md);
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		font-size: 13px;
	}

	.crumbs {
		display: none;
	}

	@media (min-width: 768px) {
		.crumbs {
			display: block;
		}
	}

	.crumbs li + li::before {
		content: '›';
		margin-right: var(--space-sm);
		color: var(--color-on-surface-variant);
	}

	.crumbs li[aria-current='page'] {
		color: var(--color-on-surface-variant);
	}

	.wizard {
		max-width: 720px;
	}

	.intro {
		margin: 0;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.row h2 {
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
	}

	.summary {
		margin: 0;
	}

	.summary dt {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.summary dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-md);
	}

	.confirm h3 {
		margin: 0;
	}

	.confirm p {
		margin: 0;
	}

	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.step {
		padding: var(--space-md);
	}

	.step.todo {
		background-color: var(--color-surface-container-low);
	}

	.step.todo h2 {
		color: var(--color-on-surface-variant);
	}

	.step-head {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.step-head h2 {
		margin: 0;
		flex: 1;
	}

	.step-head h2:focus {
		outline: none;
	}

	.step-head h2:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.num {
		display: inline-grid;
		place-items: center;
		width: 28px;
		height: 28px;
		flex-shrink: 0;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline);
		font-size: 13px;
		font-weight: 600;
	}

	.step[aria-current='step'] .num {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.step-body {
		margin-top: var(--space-md);
		padding-left: 44px;
	}

	@media (max-width: 479px) {
		.step-body {
			padding-left: 0;
		}
	}

	.how {
		margin: 0;
		padding-left: 1.2em;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.how p {
		margin: 0 0 var(--space-sm);
	}

	.how .field-hint {
		margin-top: var(--space-xs);
	}

	.email-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.email {
		padding: 8px 10px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
		overflow-wrap: anywhere;
		user-select: all;
	}

	.checks {
		margin: 0;
		padding-left: 1.2em;
		font-size: 14px;
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	.inspect-card {
		margin-top: var(--space-md);
		padding: var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
	}

	.inspect-card h3 {
		margin: 0;
	}

	.inspect-card h3:focus {
		outline: none;
	}

	.inspect-card h3:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
