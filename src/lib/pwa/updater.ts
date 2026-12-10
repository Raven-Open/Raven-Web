/**
 * PWA auto-updater: embeds the build commit hash (via SvelteKit's `kit.version`),
 * persists it in localStorage, and silently updates + reloads when on Wi-Fi
 * and `/_app/version.json` reports a newer commit hash.
 */

export const VERSION_STORAGE_KEY = 'raven-app-version';
const RELOAD_GUARD_KEY = 'raven-updating-to';
const CHECK_THROTTLE_MS = 2 * 60 * 1000;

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
					const reg = await navigator.serviceWorker.getRegistration();
					reg?.active?.postMessage({ type: 'CLEAR_SHELL_CACHE' });
					await reg?.update();
					reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
				} catch {
					// Reload will still pull fresh shell from network-first SW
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
