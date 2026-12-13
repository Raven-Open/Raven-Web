/**
 * Display preferences that follow the account (migration 0012): blur grades, and a color pick per class.
 *
 * The server is the source of truth. This module holds the pure rules (what a valid color is, how a
 * stored map is cleaned) and a small per-user device cache so the choice applies at once on the next
 * open, before `/auth/me` answers. Neither value is a grade or a credential.
 *
 * Storage rules match the grade cache and the last-user hint:
 * - persistent session ("keep me logged in"): `localStorage` only.
 * - non-persistent session: `sessionStorage` only.
 * - one key per user; everything is wiped on logout, 401 and account switch.
 *
 * No `$lib` or framework imports, so `node --test` runs it directly.
 */

/** The curated class colors (DESIGN.md §5). Must match the server's list exactly. */
export const CLASS_COLOR_IDS = [
	'bio',
	'history',
	'math',
	'art',
	'english',
	'teal',
	'amber',
	'slate'
] as const;

export type ClassColorId = (typeof CLASS_COLOR_IDS)[number];

export const CLASS_COLORS_MAX = 100;
export const CLASS_COLOR_KEY_MAX = 128;

export const PREFS_KEY_PREFIX = 'raven-ui-prefs:';

export interface UiPrefs {
	blurGrades: boolean;
	classColors: Record<string, string>;
}

/** Blur is always off and no class has a pick until the account says otherwise. */
export function defaultPrefs(): UiPrefs {
	return { blurGrades: false, classColors: {} };
}

export function isClassColorId(value: unknown): value is ClassColorId {
	return typeof value === 'string' && (CLASS_COLOR_IDS as readonly string[]).includes(value);
}

/** Keys that must never become own properties of a plain object. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * A clean copy of a class-color map: only non-empty keys up to 128 characters whose value is a
 * curated color id, at most 100 entries. Anything else (wrong type, unknown color) is dropped.
 */
export function sanitizeClassColors(raw: unknown): Record<string, string> {
	const out: Record<string, string> = {};
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
	let count = 0;
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		if (count >= CLASS_COLORS_MAX) break;
		if (key.length === 0 || key.length > CLASS_COLOR_KEY_MAX || UNSAFE_KEYS.has(key)) continue;
		if (!isClassColorId(value)) continue;
		out[key] = value;
		count += 1;
	}
	return out;
}

/** The map with one class changed; `null` removes the pick (back to the subject hue). */
export function withClassColor(
	colors: Record<string, string>,
	courseId: string,
	colorId: string | null
): Record<string, string> {
	const next = sanitizeClassColors(colors);
	if (colorId === null) {
		delete next[courseId];
		return next;
	}
	if (courseId.length === 0 || courseId.length > CLASS_COLOR_KEY_MAX || UNSAFE_KEYS.has(courseId)) {
		return next;
	}
	if (!isClassColorId(colorId)) return next;
	if (!(courseId in next) && Object.keys(next).length >= CLASS_COLORS_MAX) return next;
	next[courseId] = colorId;
	return next;
}

export function classColorsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
	const ak = Object.keys(a);
	if (ak.length !== Object.keys(b).length) return false;
	return ak.every((key) => b[key] === a[key]);
}

/** Cleans anything the server sent; a missing field keeps `fallback`'s value. */
export function normalizePrefs(
	raw: { blur_grades?: unknown; class_colors?: unknown } | null | undefined,
	fallback: UiPrefs = defaultPrefs()
): UiPrefs {
	return {
		blurGrades: typeof raw?.blur_grades === 'boolean' ? raw.blur_grades : fallback.blurGrades,
		classColors:
			raw?.class_colors === undefined ? { ...fallback.classColors } : sanitizeClassColors(raw.class_colors)
	};
}

// ---------------------------------------------------------------------------
// Device cache
// ---------------------------------------------------------------------------

/** The slice of `Storage` used here, so tests can pass a plain in-memory stand-in. */
export interface PrefsStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
	readonly length: number;
	key(index: number): string | null;
}

export interface PrefsStorages {
	local?: PrefsStorage | null;
	session?: PrefsStorage | null;
}

function browserStorage(kind: 'localStorage' | 'sessionStorage'): PrefsStorage | null {
	try {
		return ((globalThis as Record<string, unknown>)[kind] as PrefsStorage | null) ?? null;
	} catch {
		return null;
	}
}

function resolve(stores?: PrefsStorages): { local: PrefsStorage | null; session: PrefsStorage | null } {
	return {
		local: stores && 'local' in stores ? (stores.local ?? null) : browserStorage('localStorage'),
		session: stores && 'session' in stores ? (stores.session ?? null) : browserStorage('sessionStorage')
	};
}

export function prefsKey(userId: string): string {
	return `${PREFS_KEY_PREFIX}${userId}`;
}

/** The prefs in `raw` if it is a well-formed blob for `userId`, else null. */
export function parsePrefs(raw: string | null, userId: string): UiPrefs | null {
	if (!raw) return null;
	try {
		const data = JSON.parse(raw) as Record<string, unknown> | null;
		if (typeof data !== 'object' || data === null) return null;
		if (data.userId !== userId) return null;
		return {
			blurGrades: data.blurGrades === true,
			classColors: sanitizeClassColors(data.classColors)
		};
	} catch {
		return null;
	}
}

export interface CachedPrefs {
	prefs: UiPrefs;
	/** The session kind the cache was written under. */
	persistent: boolean;
}

/** This user's cached prefs from either storage; null if none (or if blocked or corrupt). */
export function readPrefs(userId: string, stores?: PrefsStorages): CachedPrefs | null {
	const { local, session } = resolve(stores);
	const candidates: Array<[PrefsStorage | null, boolean]> = [
		[local, true],
		[session, false]
	];
	for (const [store, persistent] of candidates) {
		try {
			const prefs = parsePrefs(store?.getItem(prefsKey(userId)) ?? null, userId);
			if (prefs) return { prefs, persistent };
		} catch {
			// Blocked storage reads as no cache.
		}
	}
	return null;
}

/** Saves this user's prefs in the one storage that matches the session; removes any other copy. */
export function writePrefs(
	userId: string,
	prefs: UiPrefs,
	persistent: boolean,
	stores?: PrefsStorages
): void {
	const { local, session } = resolve(stores);
	const [target, other] = persistent ? [local, session] : [session, local];
	try {
		other?.removeItem(prefsKey(userId));
	} catch {
		// Nothing was kept there.
	}
	try {
		target?.setItem(
			prefsKey(userId),
			JSON.stringify({
				userId,
				blurGrades: prefs.blurGrades,
				classColors: sanitizeClassColors(prefs.classColors),
				updatedAt: Date.now()
			})
		);
	} catch {
		// Full or blocked storage: the server still has the truth.
	}
}

function clearPrefixed(store: PrefsStorage | null): void {
	if (!store) return;
	try {
		const keys: string[] = [];
		for (let i = 0; i < store.length; i += 1) {
			const key = store.key(i);
			if (key !== null && key.startsWith(PREFS_KEY_PREFIX)) keys.push(key);
		}
		for (const key of keys) store.removeItem(key);
	} catch {
		// Nothing to clear.
	}
}

/** Logout, 401 or account switch: no user's prefs stay on this device. */
export function clearAllPrefs(stores?: PrefsStorages): void {
	const { local, session } = resolve(stores);
	clearPrefixed(local);
	clearPrefixed(session);
}
