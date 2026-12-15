/**
 * A tiny, non-sensitive hint that this browser has a signed-in student, so the app can render its
 * shell and cached data at once and confirm the session in the background (#5).
 *
 * Holds only the account id, whether onboarding is done, whether the session is "keep me logged in",
 * and a timestamp. Never an email, a name, grades or anything credential-like.
 *
 * Storage rules:
 * - persistent session: `localStorage` only (survives closing the browser, like the cookie).
 * - non-persistent session: `sessionStorage` only (gone with the tab, like a session cookie).
 *
 * No `$lib` or framework imports, so `node --test` runs it directly.
 */

export const LAST_USER_KEY = 'raven-last-user';

export interface LastUserHint {
	userId: string;
	onboardingCompleted: boolean;
	persistent: boolean;
	updatedAt: number;
}

/** The slice of `Storage` used here, so tests can pass a plain in-memory stand-in. */
export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface LastUserStorages {
	local?: StorageLike | null;
	session?: StorageLike | null;
}

function browserStorage(kind: 'localStorage' | 'sessionStorage'): StorageLike | null {
	try {
		return (globalThis as Record<string, unknown>)[kind] as StorageLike | null ?? null;
	} catch {
		// Blocked storage can throw on access.
		return null;
	}
}

function resolve(stores?: LastUserStorages): { local: StorageLike | null; session: StorageLike | null } {
	return {
		local: stores && 'local' in stores ? (stores.local ?? null) : browserStorage('localStorage'),
		session: stores && 'session' in stores ? (stores.session ?? null) : browserStorage('sessionStorage')
	};
}

function removeFrom(store: StorageLike | null): void {
	try {
		store?.removeItem(LAST_USER_KEY);
	} catch {
		// Nothing was kept there.
	}
}

/** The hint if `raw` is a well-formed one (extra fields are dropped), else null. */
export function parseLastUser(raw: string | null): LastUserHint | null {
	if (raw === null) return null;
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
	const v = value as Record<string, unknown>;
	if (typeof v.userId !== 'string' || v.userId.length === 0) return null;
	if (typeof v.onboardingCompleted !== 'boolean') return null;
	if (typeof v.persistent !== 'boolean') return null;
	if (typeof v.updatedAt !== 'number' || !Number.isFinite(v.updatedAt)) return null;
	return {
		userId: v.userId,
		onboardingCompleted: v.onboardingCompleted,
		persistent: v.persistent,
		updatedAt: v.updatedAt
	};
}

/** Reads `sessionStorage` first, then `localStorage`. A malformed entry is dropped and reads as no hint. */
export function readLastUser(stores?: LastUserStorages): LastUserHint | null {
	const { session, local } = resolve(stores);
	for (const store of [session, local]) {
		if (!store) continue;
		let raw: string | null = null;
		try {
			raw = store.getItem(LAST_USER_KEY);
		} catch {
			continue;
		}
		if (raw === null) continue;
		const hint = parseLastUser(raw);
		if (hint) return hint;
		removeFrom(store);
	}
	return null;
}

/** Writes the hint to the one store its `persistent` flag names, and removes any copy from the other. */
export function writeLastUser(hint: LastUserHint, stores?: LastUserStorages): void {
	const { session, local } = resolve(stores);
	const clean: LastUserHint = {
		userId: hint.userId,
		onboardingCompleted: hint.onboardingCompleted,
		persistent: hint.persistent,
		updatedAt: hint.updatedAt
	};
	const [target, other] = hint.persistent ? [local, session] : [session, local];
	removeFrom(other);
	try {
		target?.setItem(LAST_USER_KEY, JSON.stringify(clean));
	} catch {
		// Full or blocked: the app just boots the slow way next time.
	}
}

/** Removes the hint from both stores (logout, any 401, account deletion). */
export function clearLastUser(stores?: LastUserStorages): void {
	const { session, local } = resolve(stores);
	removeFrom(session);
	removeFrom(local);
}
