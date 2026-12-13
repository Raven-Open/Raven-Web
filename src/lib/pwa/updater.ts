/**
 * PWA auto-updater: embeds the build commit hash (via SvelteKit's `kit.version`),
 * persists it in localStorage, and silently updates + reloads when on Wi-Fi
 * and `/_app/version.json` reports a newer commit hash.
 *
 * The service worker is SvelteKit's `/service-worker.js`, whose bytes change with every
 * version. An update installs the new worker (which precaches its own shell, then
 * activates itself), so the updater only waits for that to finish before reloading;
 * it never touches the shell cache.
 */

export const VERSION_STORAGE_KEY = 'raven-app-version';
const RELOAD_GUARD_KEY = 'raven-updating-to';
const CHECK_THROTTLE_MS = 2 * 60 * 1000;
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

export function startPwaAutoUpdater(currentVersion: string): () => void {
	if (typeof window === 'undefined') return () => {};

	try {
		localStorage.setItem(VERSION_STORAGE_KEY, currentVersion);
		if (sessionStorage.getItem(RELOAD_GUARD_KEY) === currentVersion) {
			sessionStorage.removeItem(RELOAD_GUARD_KEY);
		}
	} catch {
		// Ignore storage errors
	}

	let lastCheck = 0;
	let checking = false;

	async function checkForUpdate(force = false) {
		if (checking) return;
		const now = Date.now();
		if (!force && now - lastCheck < CHECK_THROTTLE_MS) return;
		if (!isWifiAutoUpdateAllowed(getConnection(), navigator.onLine)) return;

		checking = true;
		lastCheck = now;
		try {
			const res = await fetch('/_app/version.json', { cache: 'no-store' });
			if (!res.ok) return;
			const body = (await res.json()) as { version?: unknown };
			const remoteVersion = typeof body.version === 'string' ? body.version : null;
			if (!remoteVersion || remoteVersion === currentVersion) return;

			// Guard against reload loops if CDN edge nodes briefly disagree.
			try {
				if (sessionStorage.getItem(RELOAD_GUARD_KEY) === remoteVersion) return;
				sessionStorage.setItem(RELOAD_GUARD_KEY, remoteVersion);
				localStorage.setItem(VERSION_STORAGE_KEY, remoteVersion);
			} catch {
				// Proceed even if storage is blocked
			}

			if ('serviceWorker' in navigator) {
				try {
					await installLatestWorker();
				} catch {
					// Reload anyway: the page still loads from the network or the old shell
				}
			}

			window.location.reload();
		} catch {
			// Offline or transient network error; retry on next check
		} finally {
			checking = false;
		}
	}

	const onVisibility = () => {
		if (document.visibilityState === 'visible') {
			void checkForUpdate();
		}
	};
	const onConnectionChange = () => {
		if (isWifiAutoUpdateAllowed(getConnection(), navigator.onLine)) {
			void checkForUpdate();
		}
	};

	void checkForUpdate(true);
	document.addEventListener('visibilitychange', onVisibility);
	const conn = getConnection();
	conn?.addEventListener?.('change', onConnectionChange);

	return () => {
		document.removeEventListener('visibilitychange', onVisibility);
		conn?.removeEventListener?.('change', onConnectionChange);
	};
}
