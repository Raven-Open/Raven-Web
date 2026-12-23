<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { missingPermissionNames } from '$lib/api/classroomPermissions';
	import {
		connectClassroom,
		disconnectClassroom,
		fillClassroomScript,
		getClassroomStatus,
		inspectClassroomScript,
		refreshClassroomCourses,
		runDevExecTest,
		runDevManualAudit,
		type ClassroomInspectResponse,
		type ClassroomStatus
	} from '$lib/api/classroom';
	import { ApiError } from '$lib/api/client';
	import { getStudentVueCredentials } from '$lib/api/studentvue';
	import { bankedSteps } from '$lib/onboarding/helpers';
	import { errorMessage, redirectIfUnauthorized, userError } from '$lib/auth/guard';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { studentVueStore } from '$lib/stores/studentvue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import ClassroomSetupCard from './ClassroomSetupCard.svelte';

	/**
	 * `onboarding` is the setup right after signup; otherwise it's the Settings page.
	 * `restart` (a dev tool) walks through it again even when already connected, without
	 * disconnecting anything.
	 */
	let {
		onboarding = false,
		restart = false,
		redeploy = false
	}: { onboarding?: boolean; restart?: boolean; redeploy?: boolean } = $props();
	let restarting = $state(untrack(() => restart));

	/** Onboarding goes on to Minga; from Settings the same page leads back to Settings. */
	const later = $derived(
		onboarding
			? { href: '/onboarding/minga', label: 'Skip for now' }
			: { href: '/settings', label: 'Back to settings' }
	);

	type Step = 1 | 2 | 3;

	// Raven adding its code is a loading state between steps 1 and 2, not a step.
	const setupSteps: { n: Step; title: string }[] = [
		{ n: 1, title: 'Create and share your script' },
		{ n: 2, title: 'Deploy and allow access' },
		{ n: 3, title: 'Connect Raven' }
	];
	// The redeploy page skips creating and sharing: the student's script already exists.
	const redeploySteps: { n: Step; title: string }[] = [
		{ n: 1, title: 'Update code' },
		{ n: 2, title: 'Redeploy and allow access' },
		{ n: 3, title: 'Reconnect' }
	];
	const steps = $derived(redeploy ? redeploySteps : setupSteps);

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
	/** Raven is adding its code after the student confirmed the script (the loading state). */
	let adding = $state(false);
	let fillError = $state<string | null>(null);
	let connecting = $state(false);
	let connectError = $state<string | null>(null);
	let connectMissingPermissions = $state(false);
	let connectedCount = $state<number | null>(null);
	let refreshing = $state(false);
	let refreshError = $state<string | null>(null);
	let refreshMissingPermissions = $state(false);

	let copied = $state('');
	let confirmingDisconnect = $state(false);
	let disconnecting = $state(false);
	let disconnectError = $state<string | null>(null);
	let notice = $state('');

	const isDev = $derived(authStore.user?.is_dev === true);
	const showDev = $derived(isDev && !uiStore.hideDevButtons);
	let devBusy = $state(false);
	let devSummary = $state('');
	let devLog = $state<string[]>([]);

	const email = $derived(status?.service_account_email ?? null);
	// An out-of-date connection only needs a redeploy: Raven refills the script itself.
	const needsSetup = $derived(status?.needs_setup === true && !restarting);
	const connected = $derived(status?.connected === true && !needsSetup && !restarting);
	const current = $derived(steps[step - 1]);
	/** The full setup page hands an out-of-date connection over to the redeploy page. */
	const handingOff = $derived(needsSetup && !redeploy && !onboarding);

	// Onboarding ends by pairing the classes just imported.
	$effect(() => {
		if (onboarding && connected) uiStore.pairNext = true;
	});

	/**
	 * Whether StudentVUE is connected, for the ahead-start rows on top of the rail (#47): the
	 * student sees what's already done before step 1. Cached grades count until the server says.
	 */
	let svConnected = $state(untrack(() => studentVueStore.hasCachedData || studentVueStore.loaded));
	const banked = $derived(bankedSteps({ studentvueConnected: svConnected }));

	/** Setup is finished: every rail step is done. */
	const allDone = $derived(connected);

	function stepState(n: Step): 'done' | 'current' | 'todo' {
		if (allDone) return 'done';
		return n < step ? 'done' : n === step ? 'current' : 'todo';
	}

	/** Names of the permissions the server says weren't allowed (empty when it doesn't say). */
	const missingNames = $derived(
		missingPermissionNames((connectMissingPermissions ? connectError : refreshError) ?? '')
	);
	const scriptEditorUrl = $derived(
		scriptId ? `https://script.google.com/home/projects/${encodeURIComponent(scriptId)}/edit` : null
	);

	async function loadStatus() {
		loading = true;
		loadError = null;
		// Only decorates the rail, so it never holds up or fails the page.
		void getStudentVueCredentials()
			.then((c) => (svConnected = c.connected))
			.catch(() => {});
		try {
			status = await getClassroomStatus();
			classroomStore.setStatus(status);
			const pending = isDev ? status.pending_script_id : null;
			if (pending) {
				scriptInput ||= pending;
				scriptId ??= pending;
			}
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			loadError = errorMessage(err, 'Could not check your Google Classroom connection.');
		} finally {
			loading = false;
		}
	}

	/** The server allows only a few script writes an hour, so the button waits a minute. */
	const UPDATE_COOLDOWN_MS = 60_000;
	let updateCooling = $state(false);
	let coolTimer: ReturnType<typeof setTimeout> | undefined;

	/** Writes the current code into the script the student already has. */
	async function updateScript() {
		const id = status?.update_script_id;
		if (!id || filling || updateCooling) return;
		fillError = null;
		filling = true;
		try {
			scriptId = (await fillClassroomScript(id)).script_id;
			updateCooling = true;
			coolTimer = setTimeout(() => (updateCooling = false), UPDATE_COOLDOWN_MS);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			fillError = errorMessage(err, 'Raven couldn’t update your script.');
		} finally {
			filling = false;
		}
	}

	onMount(() => {
		void (async () => {
			await loadStatus();
			if (restarting) return;
			// The redeploy page is only for an out-of-date script; the full page is for setup.
			if (redeploy && status && !status.needs_setup) {
				await goto('/settings/classroom', { replaceState: true });
				return;
			}
			if (!redeploy && !onboarding && status?.needs_setup) {
				await goto('/settings/classroom/redeploy', { replaceState: true });
				return;
			}
			// Raven writes new code once. After that, only the button does it again.
			if (status?.script_updated) {
				scriptId = status.update_script_id ?? null;
				if (redeploy && scriptId) step = 2;
			} else await updateScript();
		})();
		return () => clearTimeout(coolTimer);
	});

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
		fillError = null;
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
		adding = true;
		try {
			const res = await fillClassroomScript(value);
			if (!res.filled) {
				fillError = 'Raven couldn’t add its code to that script.';
				return;
			}
			scriptId = res.script_id;
			inspected = null;
			adding = false;
			await goTo(2);
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			fillError = errorMessage(err, 'Raven couldn’t add its code to that script.');
		} finally {
			filling = false;
			adding = false;
		}
	}

	async function connect() {
		if (!scriptId || connecting) return;
		connectError = null;
		connectMissingPermissions = false;
		connecting = true;
		try {
			const res = await connectClassroom(scriptId);
			if (!res.connected) {
				connectError = 'Raven couldn’t find your deployment yet.';
				return;
			}
			connectedCount = res.courses_count;
			restarting = false;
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
			} else if (err instanceof ApiError && err.code === 'classroom_missing_permissions') {
				connectMissingPermissions = true;
				connectError = err.message;
			} else {
				connectError = userError(err, 'Raven couldn’t connect to your script.');
			}
		} finally {
			connecting = false;
		}
	}

	async function refreshCourses() {
		if (refreshing) return;
		refreshing = true;
		refreshError = null;
		refreshMissingPermissions = false;
		try {
			const res = await refreshClassroomCourses();
			connectedCount = res.courses_count;
			// Pick up new and dropped classes, quietly.
			void studentVueStore.refresh().catch(() => {});
		} catch (err) {
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 429) {
				refreshError = 'Classes were just refreshed. Wait a minute, then try again.';
			} else if (err instanceof ApiError && err.code === 'classroom_missing_permissions') {
				refreshMissingPermissions = true;
				refreshError = err.message;
			} else {
				refreshError = userError(err, 'Couldn’t refresh your classes. Try again.');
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
			classroomStore.disconnected();
			confirmingDisconnect = false;
			connectedCount = null;
			refreshError = null;
			refreshMissingPermissions = false;
			connectMissingPermissions = false;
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

	// ---- Dev step-by-step: each call runs on its own and shows its raw result ----

	/** The link or ID in the box, falling back to the script the wizard already knows. */
	function devScriptValue(): string {
		return scriptInput.trim() || (scriptId ?? '');
	}

	/** `/connect` takes a bare ID, so pull it out of a pasted link. */
	function toScriptId(value: string): string {
		return /\/(?:d|projects)\/([A-Za-z0-9_-]+)/.exec(value)?.[1] ?? value;
	}

	function requireScript(): string {
		const value = devScriptValue();
		if (!value) throw new Error('Enter a script link or ID first.');
		return value;
	}

	async function runDev(label: string, task: () => Promise<unknown>) {
		if (devBusy) return;
		devBusy = true;
		devSummary = `${label}: running…`;
		const started = performance.now();
		let ok = true;
		let body: string;
		let failure: unknown = null;
		try {
			const result = await task();
			// The audit and /exec test report their own failures in a successful response.
			ok = (result as { ok?: boolean } | null)?.ok !== false;
			body = JSON.stringify(result ?? null, null, 2);
		} catch (err) {
			ok = false;
			failure = err;
			body =
				err instanceof ApiError
					? JSON.stringify({ status: err.status, code: err.code, message: err.message }, null, 2)
					: errorMessage(err, 'Something went wrong. Try again.');
		}
		devSummary = `${label}: ${ok ? 'ok' : 'failed'} in ${Math.round(performance.now() - started)} ms`;
		devLog = [`${devSummary}\n${body}`, ...devLog].slice(0, 20);
		devBusy = false;
		if (failure) await redirectIfUnauthorized(failure);
	}

	/** After a step that changes the connection: reload status and the class list. */
	function syncAfterDevChange() {
		void studentVueStore.refresh().catch(() => {});
		void loadStatus();
	}

	const devSteps: { label: string; task: () => Promise<unknown> }[] = [
		{
			label: '1. Inspect',
			task: async () => {
				const res = await inspectClassroomScript(requireScript());
				scriptId = res.script_id;
				return res;
			}
		},
		{
			label: '2. Fill script',
			task: async () => {
				const res = await fillClassroomScript(requireScript());
				scriptId = res.script_id;
				fillError = null;
				return res;
			}
		},
		{
			label: '3. Connect (no audit)',
			task: async () => {
				const res = await connectClassroom(toScriptId(requireScript()));
				if (res.connected) {
					connectedCount = res.courses_count;
					syncAfterDevChange();
				}
				return res;
			}
		},
		{ label: 'Manual audit', task: () => runDevManualAudit(devScriptValue() || undefined) },
		{ label: 'Test /exec (listCourses)', task: () => runDevExecTest('listCourses') },
		{ label: 'Test trigger', task: () => runDevExecTest('installPushTrigger') },
		{
			label: 'Refresh classes',
			task: async () => {
				const res = await refreshClassroomCourses();
				connectedCount = res.courses_count;
				void studentVueStore.refresh().catch(() => {});
				return res;
			}
		},
		{
			label: 'Disconnect',
			task: async () => {
				await disconnectClassroom();
				classroomStore.disconnected();
				// The link stays in the box so the steps can be run again.
				confirmingDisconnect = false;
				connectedCount = null;
				inspected = null;
				step = 1;
				syncAfterDevChange();
				return { disconnected: true };
			}
		}
	];

	function jumpToStep(n: Step) {
		const value = devScriptValue();
		if (value) scriptId = toScriptId(value);
		fillError = null;
		connectError = null;
		connectMissingPermissions = false;
		void goTo(n);
	}
</script>

{#snippet shot(src: string, alt: string, marks: { n: number; left: number; top: number }[] = [])}
	<figure class="shot">
		<img src={`/classroom/${src}`} {alt} loading="lazy" decoding="async" />
		{#each marks as m (m.n)}
			<span class="mark tabular-nums" style:left={`${m.left}%`} style:top={`${m.top}%`} aria-hidden="true">{m.n}</span>
		{/each}
	</figure>
{/snippet}

{#snippet missingPermissionsSteps()}
	<ol class="how numbered">
		<li>
			<p class="type-body">
				{#if scriptEditorUrl}
					Open your script in Google Apps Script.
				{:else}
					Open your script in <a href="https://script.google.com" target="_blank" rel="noopener noreferrer">Google Apps Script</a>.
				{/if}
			</p>
			{#if scriptEditorUrl}
				<a href={scriptEditorUrl} class="btn btn-secondary" target="_blank" rel="noopener noreferrer">
					Open your script<span class="sr-only"> (opens in a new tab)</span>
				</a>
			{/if}
		</li>
		<li>
			<p class="type-body">Pick <code class="type-mono">grantPermissions</code> in the toolbar and click <strong>Run</strong>.</p>
			{@render shot('grant-permissions.png', 'Apps Script toolbar with grantPermissions selected and Run button', [
				{ n: 1, left: 74.5, top: 26.5 },
				{ n: 2, left: 50.2, top: 26.5 }
			])}
		</li>
		<li><p class="type-body">Review the permissions, tick <strong>everything</strong>, and allow access.</p></li>
		<li><p class="type-body">Come back here and try again.</p></li>
	</ol>
{/snippet}

{#snippet permissionsAlert(message: string | null)}
	<div class="alert-error" role="alert">
		{#if missingNames.length > 0}
			Some permissions weren’t allowed: {missingNames.join(', ')}.
		{:else}
			{message ?? 'Some permissions weren’t allowed.'}
		{/if}
	</div>
{/snippet}

<div class="wizard stack">
	<p class="sr-only" role="status">{notice}</p>

	{#if (loading && !status) || handingOff}
		<div class="card"><p class="type-body muted" role="status">Checking your connection…</p></div>
	{:else if loadError}
		<section class="card stack" aria-labelledby="load-error-h">
			<h2 id="load-error-h" class="sr-only">Connection check failed</h2>
			<div class="alert-error" role="alert">{loadError}</div>
			<div class="actions">
				<button type="button" class="btn btn-primary" onclick={loadStatus} disabled={loading}>Try again</button>
			</div>
		</section>
	{:else if needsSetup && !redeploy}
		<section class="card stack" aria-labelledby="update-h">
			<h2 id="update-h" class="type-title">Redeploy your script</h2>
			<p class="type-body muted">
				Raven’s script was updated. Redeploy it on a computer to keep Classroom working.
			</p>
			{#if fillError}
				<div class="alert-error" role="alert">{fillError}</div>
				{#if disconnectError}
					<div class="alert-error" role="alert">{disconnectError}</div>
				{/if}
				<div class="actions">
					{#if !scriptEditorUrl}
						<button type="button" class="btn btn-primary" onclick={updateScript} disabled={filling}>Try again</button>
					{/if}
					<button type="button" class="btn btn-secondary" onclick={disconnect} disabled={disconnecting}>
						Start over with a new script
					</button>
				</div>
			{/if}
			{#if !scriptEditorUrl}
				{#if !fillError}
					<p class="type-body" role="status">Updating your script…</p>
				{/if}
			{:else}
				<ol class="how numbered">
					<li>
						<p class="type-body">Open your script. Raven has already updated the code.</p>
						<a href={scriptEditorUrl} class="btn btn-secondary" target="_blank" rel="noopener noreferrer">
							Open your script<span class="sr-only"> (opens in a new tab)</span>
						</a>
					</li>
					<li class="type-body">Click <strong>Deploy → New deployment → Deploy</strong>.</li>
					<li class="type-body">Allow access (read-only).</li>
				</ol>
				{#if connectError}
					{#if connectMissingPermissions}
						{@render permissionsAlert(connectError)}
						{@render missingPermissionsSteps()}
					{:else}
						<div class="alert-error" role="alert">{connectError}</div>
					{/if}
				{/if}
				<div class="actions">
					<button type="button" class="btn btn-primary" onclick={connect} disabled={connecting || filling}>
						{connecting ? 'Checking…' : 'I’ve redeployed'}
					</button>
					<button
						type="button"
						class="btn btn-secondary"
						onclick={updateScript}
						disabled={filling || connecting || updateCooling}
					>
						{filling ? 'Updating…' : updateCooling ? 'Code updated' : 'Update code'}
					</button>
				</div>
			{/if}
		</section>
	{:else}
		{#if !isDev && !connected}
			<section class="card stack mobile-gate" aria-labelledby="desktop-only-h">
				<div class="gate-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M2 19h20" /></svg>
				</div>
				<h2 id="desktop-only-h" class="type-title">
					{redeploy ? 'Redeploy your Google Classroom script on a computer' : 'Set up Google Classroom on a computer'}
				</h2>
				<p class="type-body muted">Google Apps Script only works in a desktop browser. It takes about 5 minutes.</p>
				<ClassroomSetupCard bare />
				<div class="actions">
					<a href={later.href} class="btn btn-primary">{later.label}</a>
				</div>
				{#if onboarding}
					<p class="field-hint">You can connect it any time from Settings.</p>
				{/if}
			</section>
		{/if}

		<div class="desktop-wizard" class:any-screen={isDev || connected}>
			<aside class="card rail" aria-labelledby="rail-h">
				<h2 id="rail-h" class="type-title">{redeploy ? 'Redeploy in 3 steps' : 'Setup in 3 steps'}</h2>
				<ol>
					{#if !redeploy}
						{#each banked as label (label)}
							<li class="banked">
								<span class="num" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg></span>
								<span class="rail-text">
									<span class="rail-title">{label}</span>
									<span class="rail-sub">Done</span>
								</span>
							</li>
						{/each}
					{/if}
					{#each steps as s (s.n)}
						{@const state = stepState(s.n)}
						{#if s.n === 2 && adding}
							<li class="adding" role="status">
								<span class="num spin" aria-hidden="true">
									<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.55" /></svg>
								</span>
								<span class="rail-text"><span class="rail-title">Adding Raven’s code…</span></span>
							</li>
						{/if}
						<li class={state} aria-current={state === 'current' ? 'step' : undefined}>
							<button
								type="button"
								disabled={state !== 'done' || connected || adding || filling || connecting}
								onclick={() => goTo(s.n)}
							>
								<span class="num tabular-nums" aria-hidden="true">{#if state === 'done'}<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg>{:else}{s.n}{/if}</span>
								<span class="rail-text">
									<span class="rail-title">{s.title}</span>
									<span class="rail-sub">
										{state === 'done' ? 'Done' : state === 'current' ? 'Current step' : s.n === 3 ? 'Last step' : 'Up next'}
									</span>
								</span>
							</button>
						</li>
					{/each}
				</ol>
				{#if !redeploy}
					<p class="field-hint">
						About five minutes, once. Raven only reads Classroom; it never turns work in for you.{#if onboarding}
							You can also do this later from Settings.{/if}
					</p>
				{/if}
			</aside>

			<section class="card panel" aria-labelledby={connected ? 'connected-h' : adding ? 'adding-h' : `step-${step}-title`}>
				{#if connected}
					<div class="done-body stack">
						<span class="done-icon" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="m8 12.5 2.8 2.8L16 9.5" /></svg>
						</span>
						<div class="stack tight">
							<h2 id="connected-h" class="type-headline step-heading">Connected</h2>
							{#if connectedCount !== null}
								<p class="type-body" role="status">
									Raven found <span class="tabular-nums">{connectedCount}</span>
									{connectedCount === 1 ? 'class' : 'classes'}.
								</p>
							{:else}
								<p class="type-body muted" role="status">Classes missing? Use <strong>Refresh classes</strong>.</p>
							{/if}
						</div>
						{#if refreshError}
							{#if refreshMissingPermissions}
								{@render permissionsAlert(refreshError)}
								{@render missingPermissionsSteps()}
							{:else}
								<div class="alert-error" role="alert">{refreshError}</div>
							{/if}
						{/if}
						{#if status?.script_id_hint}
							<p class="field-hint">Script <span class="type-mono">{status.script_id_hint}</span></p>
						{/if}
						<div class="actions">
							<a href={onboarding ? '/onboarding/minga' : redeploy ? '/settings' : '/classes'} class="btn btn-primary">
								{onboarding ? 'Continue' : redeploy ? 'Back to settings' : 'Go to your classes'}
							</a>
							<button type="button" class="btn btn-secondary" onclick={refreshCourses} disabled={refreshing}>
								{refreshing ? 'Refreshing…' : 'Refresh classes'}
							</button>
							{#if !confirmingDisconnect && !onboarding && !redeploy}
								<button type="button" id="disconnect-open" class="btn btn-danger" onclick={askDisconnect}>
									Disconnect
								</button>
							{/if}
						</div>

						{#if confirmingDisconnect}
							<div class="confirm" role="group" aria-labelledby="disconnect-title">
								<h3 id="disconnect-title" class="type-subtitle" tabindex="-1">Disconnect Google Classroom?</h3>
								<p class="type-body muted">
									Raven will forget your script and stop reading Classroom. Grades and attendance aren't affected.
								</p>
								{#if disconnectError}
									<div class="alert-error" role="alert">{disconnectError}</div>
								{/if}
								<div class="actions">
									<button type="button" class="btn btn-danger" onclick={disconnect} disabled={disconnecting}>
										{disconnecting ? 'Disconnecting…' : 'Disconnect Classroom'}
									</button>
									<button type="button" class="btn btn-secondary" onclick={cancelDisconnect} disabled={disconnecting}>
										Keep connected
									</button>
								</div>
							</div>
						{/if}
					</div>
					{#if !redeploy}
						<div class="foot">
							<a href={later.href} class="link later">{later.label}</a>
						</div>
					{/if}
				{:else if adding}
					<div class="adding-body">
						<span class="spinner" aria-hidden="true"></span>
						<h2 id="adding-h" class="type-body" role="status">Raven is adding its code to your script…</h2>
					</div>
					<div class="foot">
						<a href={later.href} class="link later">{later.label}</a>
					</div>
				{:else}
					{#if showDev}
						<div class="dev-row" role="group" aria-label="Jump to step (dev)">
							{#each steps as s (s.n)}
								<button
									type="button"
									class="btn btn-dev btn-sm"
									aria-pressed={step === s.n}
									onclick={() => jumpToStep(s.n)}
								>
									Step {s.n}
								</button>
							{/each}
						</div>
					{/if}
					<h2 id={`step-${step}-title`} class="type-headline step-heading" tabindex="-1">{current.title}</h2>

					{#if step === 1 && redeploy}
						<div class="step-body stack">
							<p class="type-body">Raven writes its new code into your existing script.</p>
							{#if filling}
								<p class="type-body" role="status">Updating your script…</p>
							{:else if fillError}
								<div class="alert-error" role="alert">{fillError}</div>
							{:else if scriptId}
								<p class="type-body" role="status">Raven updated your script.</p>
							{/if}
							<div class="actions">
								<button
									type="button"
									class="btn btn-secondary"
									onclick={updateScript}
									disabled={filling || updateCooling || !status?.update_script_id}
								>
									{filling ? 'Updating…' : updateCooling ? 'Code updated' : 'Update code'}
								</button>
							</div>
						</div>
					{:else if step === 1}
						<div class="step-body stack">
							<ol class="how lettered">
								<li>
									<a
										href="https://script.new"
										class="btn btn-secondary"
										target="_blank"
										rel="noopener noreferrer"
									>
										Open script.new<span class="sr-only"> (opens in a new tab)</span>
									</a>
									<p class="field-hint">Creates a blank script in your Google account.</p>
									<p class="field-hint">Keep this tab open and come back here after each step.</p>
									{@render shot('blank-editor.png', 'Google Apps Script blank editor with Share icon at top right', [
										{ n: 1, left: 84.3, top: 13.5 }
									])}
								</li>
								<li>
									<p class="type-body">
										Click <strong>Share</strong> and add this address as an <strong>Editor</strong>:
									</p>
									{#if email}
										<div class="email-row">
											<code class="type-mono email" id="sa-email">{email}</code>
											<button type="button" class="btn btn-secondary btn-sm" onclick={copyEmail} aria-describedby="sa-email">
												Copy address
											</button>
										</div>
										<p class="field-hint">This lets Raven put its code in your script. It can’t open anything else in your Google Drive.</p>
									<p class="field-hint">Raven only reads Classroom. Your class list and assignment edits are visible to Raven’s server, and your grades stay encrypted. Disconnect here, or delete your account in Settings, to remove it.</p>
										<p class="field-hint" role="status">{copied}</p>
									{:else}
										<div class="alert-info" role="status">
											Google Classroom isn’t set up on this Raven server yet, so there’s no address to share with. Ask
											whoever runs Raven to finish setup, then come back.
										</div>
									{/if}
									{@render shot('share-dialog.png', 'Google Apps Script share dialog with service account address entered', [
										{ n: 1, left: 88, top: 26 }
									])}
									<p class="field-hint">If your school warns the address is external, click <strong>Share anyway</strong>.</p>
									{@render shot('share-anyway.png', 'External sharing warning dialog with Share anyway button', [
										{ n: 1, left: 83, top: 88 }
									])}
								</li>
								<li>
									<form id="script-form" class="stack" onsubmit={inspectScript}>
										<div class="field">
											<label class="field-label" for="script-link">Paste your script’s link</label>
											<input
												id="script-link"
												class="input"
												type="text"
												inputmode="url"
												autocomplete="off"
												autocapitalize="off"
												spellcheck="false"
												placeholder="https://script.google.com/…"
												bind:value={scriptInput}
												oninput={() => {
													inspected = null;
													inspectError = null;
												}}
											/>
										</div>
										{#if inspectError}
											<div class="alert-error" role="alert">{inspectError}</div>
										{/if}
									</form>
								</li>
							</ol>

							{#if inspected}
								<div class="inspect-card stack" role="region" aria-labelledby="inspect-confirm-title">
									{#if !inspected.can_edit}
										<h3 id="inspect-confirm-title" class="sr-only" tabindex="-1">Raven needs Editor access</h3>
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
										{#if fillError}
											<div class="alert-error" role="alert">{fillError}</div>
											<ul class="checks">
												<li>
													The script is shared with <span class="type-mono">{email ?? 'Raven’s address'}</span> as
													<strong>Editor</strong>, not Viewer.
												</li>
												<li>It’s a new, blank script, with nothing you wrote in it.</li>
												<li>The link is from the script that’s open in your browser.</li>
											</ul>
										{/if}
										<div class="actions">
											<button type="button" class="btn btn-primary" onclick={confirmAndFill} disabled={filling}>
												Yes, this is my script
											</button>
											<button type="button" class="btn btn-secondary" onclick={resetInspect} disabled={filling}>
												Use a different link
											</button>
										</div>
									{/if}
								</div>
							{/if}
						</div>
					{:else if step === 2}
						<div class="step-body stack">
							<ol class="how numbered">
								<li>
									<p class="type-body">Open your script.</p>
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
								<li>
									<p class="type-body">
										Click <strong>Deploy → New deployment → Deploy</strong>. The settings are already filled in.
									</p>
									{@render shot('deploy-dialog.png', 'New deployment dialog with Deploy button highlighted', [
										{ n: 1, left: 91.7, top: 94.5 }
									])}
								</li>
								<li>
									<p class="type-body">
										Click <strong>Authorize access</strong>, tick <strong>Select all</strong> and click <strong>Continue</strong>.
									</p>
									{@render shot('authorize.png', 'Authorize access dialog and Select all checkbox', [
										{ n: 1, left: 24, top: 22.5 },
										{ n: 2, left: 54, top: 60.5 }
									])}
									{@render shot('consent-continue.png', 'Google consent screen with Continue button', [
										{ n: 1, left: 73, top: 92 }
									])}
								</li>
								<li>
									<p class="type-body">
										When Google shows <strong>Deployment successfully created</strong>, click <strong>Done</strong>.
									</p>
									{@render shot('deployed.png', 'Deployment successfully created dialog')}
								</li>
							</ol>
						</div>
					{:else}
						<div class="step-body stack">
							<p class="type-body">Raven checks your deployment and imports your classes.</p>
							{#if connectError}
								{#if connectMissingPermissions}
									{@render permissionsAlert(connectError)}
									{@render missingPermissionsSteps()}
								{:else}
									<div class="alert-error" role="alert">{connectError}</div>
									<p class="field-hint">
										If Raven can’t find it, make sure you finished <strong>Deploy → New deployment</strong> and allowed access
										in step 2.
									</p>
								{/if}
							{/if}
						</div>
					{/if}

					<div class="foot">
						<div>
							{#if step === 2}
								<button type="button" class="btn btn-secondary" onclick={() => goTo(1)}>Back</button>
							{:else if step === 3}
								<button type="button" class="btn btn-secondary" onclick={() => goTo(2)} disabled={connecting}>Back</button>
							{/if}
						</div>
						<div class="foot-right">
							<a href={later.href} class="link later">{later.label}</a>
							{#if step === 1 && redeploy}
								<button type="button" class="btn btn-primary" onclick={() => goTo(2)} disabled={!scriptId || filling}>
									Continue
								</button>
							{:else if step === 1}
								{#if scriptId && !inspected}
									<button type="button" class="btn btn-secondary" onclick={() => goTo(2)}>Continue to step 2</button>
								{/if}
								{#if !inspected}
									<button
										type="submit"
										form="script-form"
										class="btn btn-primary"
										disabled={!email || !scriptInput.trim() || inspecting || filling}
									>
										{inspecting ? 'Checking script…' : 'Check script'}
									</button>
								{/if}
							{:else if step === 2}
								<button type="button" class="btn btn-primary" onclick={() => goTo(3)}>I’ve deployed it</button>
							{:else}
								<button type="button" class="btn btn-primary" onclick={connect} disabled={connecting}>
									{connecting ? 'Checking…' : redeploy ? 'Reconnect' : 'Connect Google Classroom'}
								</button>
							{/if}
						</div>
					</div>
				{/if}
			</section>
		</div>
	{/if}

	{#if showDev && !(loading && !status)}
		<section class="card dev-card stack" aria-labelledby="dev-steps-h">
			<h2 id="dev-steps-h" class="type-subtitle">Dev step-by-step</h2>
			<div class="field">
				<label class="field-label" for="dev-script">Script link or ID</label>
				<input
					id="dev-script"
					class="input"
					type="text"
					inputmode="url"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					bind:value={scriptInput}
					oninput={() => {
						inspected = null;
						inspectError = null;
					}}
				/>
			</div>
			<div class="dev-row">
				{#each devSteps as s (s.label)}
					<button type="button" class="btn btn-dev" disabled={devBusy} onclick={() => runDev(s.label, s.task)}>
						{s.label}
					</button>
				{/each}
			</div>
			<p class="dev-status" role="status">{devSummary}</p>
			{#if devLog.length > 0}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll it) -->
				<pre class="dev-log" role="region" aria-label="Dev step log, newest first" tabindex="0">{devLog.join('\n\n')}</pre>
			{/if}
		</section>
	{/if}
</div>

<style>
	.wizard {
		width: 100%;
		min-width: 0;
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

	.rail,
	.panel {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.rail h2,
	.rail p {
		margin: 0;
	}

	.rail ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.rail button {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		width: 100%;
		padding: 8px;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--color-on-surface);
		font-family: var(--font-sans);
		text-align: left;
		cursor: pointer;
	}

	.rail button:disabled {
		cursor: default;
	}

	/* Steps already done before the rail starts: same row as a step, but not a button. */
	.rail li.banked {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 8px;
	}

	.rail li.done button:not(:disabled):hover {
		border-color: var(--color-outline-variant);
	}

	.rail li.current button {
		border-color: var(--color-outline-variant);
		background-color: var(--color-surface-container-high);
	}

	.rail-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.rail-title {
		font-size: 14px;
		font-weight: 600;
	}

	.rail-sub {
		font-size: 13px;
		color: var(--color-on-surface-variant);
	}

	.num {
		display: inline-grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex-shrink: 0;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		font-size: 12px;
		font-weight: 600;
	}

	.rail li.current .num {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	.step-heading {
		margin: 0;
	}

	.step-heading:focus {
		outline: none;
	}

	.step-heading:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding-top: var(--space-md);
		border-top: 1px solid var(--color-outline-variant);
	}

	.foot-right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-md);
		margin-left: auto;
	}

	.later {
		font-size: 14px;
		font-weight: 600;
	}

	.how > li {
		min-width: 0;
	}

	.how {
		margin: 0;
		padding-left: 1.4em;
		list-style: lower-alpha;
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.how.numbered {
		list-style: decimal;
	}

	.how > li::marker {
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.shot {
		position: relative;
		margin: var(--space-sm) 0 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		overflow: hidden;
		background-color: var(--color-surface-container-lowest, var(--color-card));
	}

	.shot img {
		display: block;
		width: 100%;
		height: auto;
	}

	.mark {
		position: absolute;
		transform: translate(-50%, -50%);
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-full);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		border: 2px solid var(--color-primary);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primary) 30%, transparent);
		font-size: 12px;
		font-weight: 600;
		pointer-events: none;
	}

	.rail li.adding {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px;
		color: var(--color-on-surface-variant);
	}

	.rail li.adding .num {
		border-style: dashed;
	}

	.spin svg,
	.spinner {
		animation: classroom-spin 0.9s linear infinite;
	}

	.spinner {
		width: 32px;
		height: 32px;
		border-radius: var(--radius-full);
		border: 3px solid var(--color-outline-variant);
		border-top-color: var(--color-primary);
	}

	@media (prefers-reduced-motion: reduce) {
		.spin svg,
		.spinner {
			animation-duration: 3s;
		}
	}

	@keyframes classroom-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.adding-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-md);
		padding: var(--space-xl) 0;
		text-align: center;
	}

	.adding-body h2 {
		margin: 0;
		font-weight: 400;
	}

	.done-body {
		align-items: flex-start;
	}

	.done-icon {
		color: var(--color-primary);
		display: inline-flex;
	}

	.tight {
		gap: var(--space-xs);
	}

	.tight :global(h2),
	.tight :global(p) {
		margin: 0;
	}

	.gate-icon {
		color: var(--color-primary);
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
		min-width: 0;
		max-width: 100%;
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
	.desktop-wizard {
		display: none;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: var(--space-lg);
	}

	.desktop-wizard.any-screen {
		display: grid;
	}

	/* The current step is outlined, not just announced. */
	[aria-pressed='true'].btn-dev {
		outline: 2px solid var(--color-on-surface);
		outline-offset: 1px;
	}

	@media (min-width: 768px) {
		.mobile-gate {
			display: none;
		}

		.desktop-wizard {
			display: grid;
		}
	}

	@media (min-width: 900px) {
		.desktop-wizard {
			grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
		}
	}
</style>
