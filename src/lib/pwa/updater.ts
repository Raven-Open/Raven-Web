/**
 * PWA auto-updater. The build version is `r<RELEASE>-<sha12>-<BUILD_ID>` (SvelteKit's
 * `kit.version`, see `svelte.config.js`); `/_app/version.json` reports the newest one.
 *
 * - Same string: nothing. Newer release 0-3 ahead: a quiet update, only on Wi-Fi.
 *   More than 3 ahead (or the server answered 426): a forced update on any connection.
 * - A visible page is never reloaded. An update applies when the page is hidden or on
 *   the next navigation, so a typed password or an open dialog isn't lost; the shell
 *   shows a quiet "Update ready" meanwhile. The one exception is a forced update at
 *   app launch or after a 426, which shows the full-screen "Updating Raven" state.
 *
 * The service worker is SvelteKit's `/service-worker.js`, whose bytes change with every
 * version. An update installs the new worker (which precaches its own shell, then
 * activates itself) only when it is about to apply, because activating it drops the old
 * shell's assets from under a visible page. The updater never touches the shell cache.
 */

import { RELEASE_WINDOW, onForcedUpdateRequest, parseRelease } from './release.ts';

export const VERSION_STORAGE_KEY = 'raven-app-version';
const RELOAD_GUARD_KEY = 'raven-updating-to';
const CHECK_THROTTLE_MS = 2 * 60 * 1000;
/** A 426 can repeat on every API call; the version check it triggers runs at most this often. */
const REFUSED_THROTTLE_MS = 10 * 1000;
const WORKER_ACTIVATION_TIMEOUT_MS = 10_000;

export interface WorkerLike {
	state: string;
	postMessage(message: unknown): void;
	addEventListener(type: 'statechange', listener: () => void): void;
	removeEventListener(type: 'statechange', listener: () => void): void;
}

/**
 * Resolves once a freshly installing service worker has taken over (`activated`), failed
 * to install (`redundant`), or `timeoutMs` passes. A worker that finishes installing and
 * is left waiting is nudged with `SKIP_WAITING`.
 */
export function waitForWorkerActivation(
	worker: WorkerLike,
	timeoutMs = WORKER_ACTIVATION_TIMEOUT_MS
): Promise<'activated' | 'redundant' | 'timeout'> {
	return new Promise((resolve) => {
		let nudged = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const finish = (result: 'activated' | 'redundant' | 'timeout') => {
			clearTimeout(timer);
			worker.removeEventListener('statechange', check);
			resolve(result);
		};
		function check() {
			if (worker.state === 'activated') return finish('activated');
			if (worker.state === 'redundant') return finish('redundant');
			if (worker.state === 'installed' && !nudged) {
				nudged = true;
				worker.postMessage({ type: 'SKIP_WAITING' });
			}
		}

		timer = setTimeout(() => finish('timeout'), timeoutMs);
		worker.addEventListener('statechange', check);
		check();
	});
}

/** Asks the browser for the newest `/service-worker.js` and waits for it to take over. */
async function installLatestWorker(): Promise<void> {
	const reg = await navigator.serviceWorker.getRegistration();
	if (!reg) return;
	await reg.update();
	const worker = reg.installing ?? reg.waiting;
	if (worker) await waitForWorkerActivation(worker);
}

export interface NetworkConnectionLike {
	type?: string;
	saveData?: boolean;
	addEventListener?: (type: 'change', listener: () => void) => void;
	removeEventListener?: (type: 'change', listener: () => void) => void;
}

/**
 * True when the device is on Wi-Fi / wired Ethernet (never auto-updates on cellular
 * or when Data Saver is enabled). On browsers that do not expose `connection.type`
 * (e.g. Safari/Firefox), falls back to `!saveData` while online.
 */
export function isWifiAutoUpdateAllowed(
	conn: NetworkConnectionLike | undefined,
	online = true
): boolean {
	if (!online) return false;
	if (conn?.saveData) return false;
	if (typeof conn?.type === 'string' && conn.type.length > 0 && conn.type !== 'unknown') {
		return conn.type === 'wifi' || conn.type === 'ethernet';
	}
	return true;
}

function getConnection(): NetworkConnectionLike | undefined {
	if (typeof navigator === 'undefined') return undefined;
	return (navigator as Navigator & { connection?: NetworkConnectionLike }).connection;
}

/** What the shell shows: nothing, the quiet "Update ready", or the full-screen "Updating Raven". */
export type UpdaterState = 'idle' | 'ready' | 'updating';

/** Why a version check runs. `refused` is the server's 426. */
export type UpdateTrigger = 'launch' | 'poll' | 'visible' | 'refused';

export interface UpdateInput {
	current: string;
	remote: string;
	connection: NetworkConnectionLike | undefined;
	online: boolean;
	trigger: UpdateTrigger;
	/** The `raven-updating-to` guard: the version this session already reloaded towards. */
	guard: string | null;
}

export type UpdateDecision =
	| {
			kind: 'none';
			reason: 'same' | 'older' | 'guarded' | 'offline' | 'metered';
	  }
	| { kind: 'quiet' }
	/** `immediate`: show "Updating Raven" now instead of waiting for hidden or a navigation. */
	| { kind: 'forced'; immediate: boolean };

/**
 * The whole update policy, as a pure function.
 *
 * | behind (remote - mine) | connection            | result                                   |
 * | ---------------------- | --------------------- | ---------------------------------------- |
 * | same version string    | any                   | nothing                                  |
 * | below 0                | any                   | nothing (an edge node briefly disagrees) |
 * | 0 to 3                 | Wi-Fi / unknown       | quiet update                             |
 * | 0 to 3                 | cellular / Data Saver | nothing                                  |
 * | above 3                | any                   | forced; immediate at launch or on a 426  |
 * | 426, any release       | any                   | forced and immediate                     |
 *
 * Offline is always nothing: nothing can be fetched. The guard stops a reload loop when
 * an edge node keeps serving the old build after a reload.
 */
export function decideUpdate(input: UpdateInput): UpdateDecision {
	const { current, remote, connection, online, trigger, guard } = input;
	if (remote === current) return { kind: 'none', reason: 'same' };
	if (guard !== null && guard === remote) return { kind: 'none', reason: 'guarded' };
	if (!online) return { kind: 'none', reason: 'offline' };

	const behind = parseRelease(remote) - parseRelease(current);
	if (behind < 0) return { kind: 'none', reason: 'older' };

	const refused = trigger === 'refused';
	if (behind > RELEASE_WINDOW || refused) {
		return { kind: 'forced', immediate: refused || trigger === 'launch' };
	}
	if (!isWifiAutoUpdateAllowed(connection, online)) return { kind: 'none', reason: 'metered' };
	return { kind: 'quiet' };
}

/**
 * Whether a decided update may reload the page now. A visible page is only reloaded for
 * an immediate forced update (launch or 426) or when the student is already navigating.
 */
export function canApplyNow(
	decision: UpdateDecision,
	ctx: { visible: boolean; navigating: boolean }
): boolean {
	if (decision.kind === 'none') return false;
	if (decision.kind === 'forced' && decision.immediate) return true;
	return !ctx.visible || ctx.navigating;
}

export interface UpdaterDeps {
	currentVersion: string;
	/** `/_app/version.json`'s version, or null when it can't be read. */
	fetchRemoteVersion(): Promise<string | null>;
	getConnection(): NetworkConnectionLike | undefined;
	isOnline(): boolean;
	isVisible(): boolean;
	now(): number;
	/** The `raven-updating-to` reload guard (sessionStorage). */
	guard: { get(): string | null; set(version: string): void };
	rememberVersion(version: string): void;
	installWorker(): Promise<void>;
	/** Reloads the page, or loads `href` when the student was navigating there. */
	reload(href: string | null): void;
	onState(state: UpdaterState): void;
	/** Runs `fn` after `ms`; returns the cancel function. */
	later(fn: () => void, ms: number): () => void;
}

export interface Updater {
	check(trigger: UpdateTrigger): Promise<void>;
	/** The page became hidden: apply a pending update. */
	pageHidden(): void;
	/**
	 * The student is navigating to `href`. Returns true when the updater took over: the
	 * navigation must be cancelled, because the updater loads `href` itself.
	 */
	navigating(href: string): boolean;
	/** The student asked to update now (the shell's "Update ready"). */
	applyNow(): void;
}

/** Full-screen "Updating Raven" waits this long on a student-started navigation, so a quick install never flashes it. */
const NAVIGATION_PATIENCE_MS = 400;

/** The updater without any DOM: every effect comes in through `deps`, so it is testable. */
export function createUpdater(deps: UpdaterDeps): Updater {
	let lastCheck = Number.NEGATIVE_INFINITY;
	let checking = false;
	let applying = false;
	let pending: { remote: string; decision: UpdateDecision } | null = null;
	let state: UpdaterState = 'idle';

	function publish(next: UpdaterState) {
		if (next === state) return;
		state = next;
		deps.onState(next);
	}

	async function apply(navigateTo: string | null, asked = false) {
		if (!pending || applying) return;
		const { remote, decision } = pending;
		// A navigation or a tap on "Update ready" is the student choosing to leave this page state.
		const navigating = navigateTo !== null || asked;
		applying = true;

		// The student is looking at the page: say so, but only once it isn't instant.
		let cancelPatience = () => {};
		if (decision.kind === 'forced' && decision.immediate) publish('updating');
		else if (navigating) cancelPatience = deps.later(() => publish('updating'), NAVIGATION_PATIENCE_MS);

		try {
			await deps.installWorker();
		} catch {
			// Reload anyway: the page still loads from the network or the old shell
		}
		cancelPatience();

		// The page came back to the foreground while the worker installed: wait again.
		if (!canApplyNow(decision, { visible: deps.isVisible(), navigating })) {
			applying = false;
			publish('ready');
			return;
		}

		// Guard against reload loops if CDN edge nodes briefly disagree.
		try {
			deps.guard.set(remote);
			deps.rememberVersion(remote);
		} catch {
			// Proceed even if storage is blocked
		}
		publish('updating');
		deps.reload(navigateTo);
	}

	return {
		async check(trigger) {
			if (checking || applying || !deps.isOnline()) return;
			const now = deps.now();
			const throttle = trigger === 'launch' ? 0 : trigger === 'refused' ? REFUSED_THROTTLE_MS : CHECK_THROTTLE_MS;
			if (now - lastCheck < throttle) return;

			checking = true;
			lastCheck = now;
			let applyNow = false;
			try {
				const remote = await deps.fetchRemoteVersion();
				if (!remote) return;
				const decision = decideUpdate({
					current: deps.currentVersion,
					remote,
					connection: deps.getConnection(),
					online: deps.isOnline(),
					trigger,
					guard: deps.guard.get()
				});
				if (decision.kind === 'none') {
					pending = null;
					publish('idle');
					return;
				}
				pending = { remote, decision };
				applyNow = canApplyNow(decision, { visible: deps.isVisible(), navigating: false });
				if (!applyNow) publish('ready');
			} catch {
				// Offline or transient network error; retry on next check
			} finally {
				checking = false;
			}
			if (applyNow) await apply(null);
		},
		pageHidden() {
			if (pending && !deps.isVisible()) void apply(null);
		},
		navigating(href) {
			if (!pending || applying) return false;
			void apply(href);
			return true;
		},
		applyNow() {
			void apply(null, true);
		}
	};
}

export interface PwaUpdaterHandle {
	stop(): void;
	navigating(href: string): boolean;
	applyNow(): void;
}

export function startPwaAutoUpdater(
	currentVersion: string,
	onState: (state: UpdaterState) => void = () => {}
): PwaUpdaterHandle {
	if (typeof window === 'undefined') return { stop: () => {}, navigating: () => false, applyNow: () => {} };

	try {
		localStorage.setItem(VERSION_STORAGE_KEY, currentVersion);
		if (sessionStorage.getItem(RELOAD_GUARD_KEY) === currentVersion) {
			sessionStorage.removeItem(RELOAD_GUARD_KEY);
		}
	} catch {
		// Ignore storage errors
	}

	const updater = createUpdater({
		currentVersion,
		async fetchRemoteVersion() {
			const res = await fetch('/_app/version.json', { cache: 'no-store' });
			if (!res.ok) return null;
			const body = (await res.json()) as { version?: unknown };
			return typeof body.version === 'string' ? body.version : null;
		},
		getConnection,
		isOnline: () => navigator.onLine,
		isVisible: () => document.visibilityState === 'visible',
		now: () => Date.now(),
		guard: {
			get: () => {
				try {
					return sessionStorage.getItem(RELOAD_GUARD_KEY);
				} catch {
					return null;
				}
			},
			set: (version) => sessionStorage.setItem(RELOAD_GUARD_KEY, version)
		},
		rememberVersion: (version) => localStorage.setItem(VERSION_STORAGE_KEY, version),
		async installWorker() {
			if ('serviceWorker' in navigator) await installLatestWorker();
		},
		reload(href) {
			if (href === null) window.location.reload();
			else window.location.assign(href);
		},
		onState,
		later(fn, ms) {
			const timer = setTimeout(fn, ms);
			return () => clearTimeout(timer);
		}
	});

	const onVisibility = () => {
		if (document.visibilityState === 'visible') void updater.check('visible');
		else updater.pageHidden();
	};
	const onConnectionChange = () => {
		void updater.check('poll');
	};

	void updater.check('launch');
	document.addEventListener('visibilitychange', onVisibility);
	const conn = getConnection();
	conn?.addEventListener?.('change', onConnectionChange);
	const stopRefused = onForcedUpdateRequest(() => void updater.check('refused'));

	return {
		stop() {
			document.removeEventListener('visibilitychange', onVisibility);
			conn?.removeEventListener?.('change', onConnectionChange);
			stopRefused();
		},
		navigating: (href) => updater.navigating(href),
		applyNow: () => updater.applyNow()
	};
}
