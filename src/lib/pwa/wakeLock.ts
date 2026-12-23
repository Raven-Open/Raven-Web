/**
 * Screen Wake Lock controller for the full-screen student ID barcode sheet.
 * Pure (no Svelte or global `navigator` dependency required) so `node --test` runs it directly.
 */

export interface WakeLockSentinelLike {
	released?: boolean;
	release(): Promise<void>;
	addEventListener?(type: 'release', listener: () => void): void;
	removeEventListener?(type: 'release', listener: () => void): void;
}

export interface WakeLockApiLike {
	request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

export interface WakeLockEnv {
	getWakeLock(): WakeLockApiLike | null;
	isVisible(): boolean;
}

export interface WakeLockController {
	/** Requests a screen wake lock while the sheet is open and the document is visible. */
	acquire(): Promise<void>;
	/** Releases any held wake lock and cancels in-flight requests. */
	release(): Promise<void>;
	/** Handles `visibilitychange`: releases when hidden, re-acquires when visible if still wanted. */
	handleVisibilityChange(): Promise<void>;
	/** True when a live sentinel is currently held. */
	isHeld(): boolean;
}

export function browserWakeLockEnv(): WakeLockEnv {
	return {
		getWakeLock() {
			if (typeof navigator === 'undefined') return null;
			const wl = (navigator as Navigator & { wakeLock?: WakeLockApiLike }).wakeLock;
			return wl && typeof wl.request === 'function' ? wl : null;
		},
		isVisible() {
			return typeof document === 'undefined' ? true : document.visibilityState === 'visible';
		}
	};
}

export function createWakeLockController(env: WakeLockEnv = browserWakeLockEnv()): WakeLockController {
	let wanted = false;
	let generation = 0;
	let sentinel: WakeLockSentinelLike | null = null;
	let onSentinelRelease: (() => void) | null = null;

	function detach(target: WakeLockSentinelLike | null) {
		if (target && onSentinelRelease) {
			try {
				target.removeEventListener?.('release', onSentinelRelease);
			} catch {
				// Ignore listener cleanup failures.
			}
		}
		if (target === sentinel) {
			sentinel = null;
			onSentinelRelease = null;
		}
	}

	async function releaseSentinelOnly(): Promise<void> {
		const current = sentinel;
		if (!current) return;
		detach(current);
		try {
			await current.release();
		} catch {
			// UA may already have released the sentinel.
		}
	}

	async function requestIfVisible(): Promise<void> {
		if (!wanted || !env.isVisible()) return;
		if (sentinel && !sentinel.released) return;
		const api = env.getWakeLock();
		if (!api) return;
		const mine = ++generation;
		try {
			const next = await api.request('screen');
			if (mine !== generation || !wanted || !env.isVisible()) {
				try {
					await next.release();
				} catch {
					// Already released.
				}
				return;
			}
			detach(sentinel);
			sentinel = next;
			onSentinelRelease = () => detach(next);
			next.addEventListener?.('release', onSentinelRelease);
		} catch {
			// Unsupported, battery saver, or permission denied: fail silently.
		}
	}

	return {
		async acquire() {
			wanted = true;
			await requestIfVisible();
		},
		async release() {
			wanted = false;
			generation += 1;
			await releaseSentinelOnly();
		},
		async handleVisibilityChange() {
			if (!env.isVisible()) {
				generation += 1;
				await releaseSentinelOnly();
			} else if (wanted) {
				await requestIfVisible();
			}
		},
		isHeld() {
			return sentinel !== null && !sentinel.released;
		}
	};
}
