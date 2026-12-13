/**
 * Pure helpers for `src/service-worker.ts`, kept free of service-worker globals so
 * they can be unit-tested with `node --test`. The service worker caches the app
 * shell only: student data, `/api`, `/_app/version.json`, cross-origin requests
 * and anything that isn't a GET never enter a cache.
 */

const BOOTSTRAP_SCRIPT_RE = /<script\b[^>]*?\bsrc\s*=\s*["'](\/_app\/bootstrap\.[A-Za-z0-9_-]+\.js)["']/gi;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const SAFE_PUSH_TAG_RE = /^[A-Za-z0-9._:-]{1,64}$/;

const DEFAULT_PUSH_TITLE = 'Raven';
const DEFAULT_PUSH_BODY = 'Open Raven to keep syncing';

export interface ParsedPushPayload {
	title: string;
	body: string;
	url: string;
	tag?: string;
	renotify?: boolean;
}

/** Paths that must never be cached or answered from a cache. */
function isNeverCachedPath(pathname: string): boolean {
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// Malformed escapes: treat the raw string conservatively below.
	}
	path = path.toLowerCase().replace(/\/{2,}/g, '/');
	return (
		path === '/api' ||
		path.startsWith('/api/') ||
		path === '/_app/version.json' ||
		path === '/service-worker.js' ||
		path === '/sw.js'
	);
}

/**
 * Sanitizes a notification target URL to a same-origin URL string, rejecting
 * backslashes, ASCII control characters, and cross-origin URLs. Anything unsafe
 * becomes the app root.
 */
export function sanitizeSameOriginUrl(rawUrl: unknown, origin: string): string {
	const fallback = origin + '/';
	if (typeof rawUrl !== 'string') return fallback;
	if (rawUrl.includes('\\') || CONTROL_CHARS_RE.test(rawUrl)) return fallback;
	try {
		const parsed = new URL(rawUrl, origin);
		if (parsed.origin !== origin) return fallback;
		return parsed.href;
	} catch {
		return fallback;
	}
}

/**
 * Parses and sanitizes an incoming Web Push payload.
 * Accepts an optional safe ASCII slug `tag` (max 64 chars, no control chars or whitespace)
 * so notifications like "Today" or "Grade digest" replace in place instead of stacking.
 * `renotify` is kept only as a boolean when `tag` is present.
 */
export function parsePushPayload(raw: unknown, origin: string): ParsedPushPayload {
	const result: ParsedPushPayload = {
		title: DEFAULT_PUSH_TITLE,
		body: DEFAULT_PUSH_BODY,
		url: sanitizeSameOriginUrl('/', origin)
	};

	if (!raw || typeof raw !== 'object') return result;
	const payload = raw as Record<string, unknown>;

	if (typeof payload.title === 'string' && payload.title.trim()) {
		result.title = payload.title.trim();
	}
	if (typeof payload.body === 'string' && payload.body.trim()) {
		result.body = payload.body.trim();
	}
	if (typeof payload.url === 'string') {
		result.url = sanitizeSameOriginUrl(payload.url, origin);
	}
	if (typeof payload.tag === 'string' && SAFE_PUSH_TAG_RE.test(payload.tag)) {
		result.tag = payload.tag;
		if (typeof payload.renotify === 'boolean') {
			result.renotify = payload.renotify;
		}
	}

	return result;
}

/**
 * True when a request may be answered by the service worker at all: a same-origin
 * GET that isn't `/api`, `/_app/version.json` or the worker script itself.
 */
export function isCacheableRequest(method: string, url: URL, origin: string): boolean {
	if (method.toUpperCase() !== 'GET') return false;
	if (url.origin !== origin) return false;
	return !isNeverCachedPath(url.pathname);
}

/**
 * True when a response may be added to the shell cache at runtime on a cache miss:
 * content-hashed build output and the externalized bootstrap script.
 */
export function shouldCachePath(pathname: string): boolean {
	if (isNeverCachedPath(pathname)) return false;
	return (
		pathname.startsWith('/_app/immutable/') || /^\/_app\/bootstrap\.[A-Za-z0-9_-]+\.js$/.test(pathname)
	);
}

/**
 * True when a file from SvelteKit's static `files` list belongs in the install-time
 * precache. Skips junk, source maps, and the large help and Classroom setup
 * screenshots (bandwidth matters; they are fetched when viewed).
 */
export function shouldPrecacheFile(pathname: string): boolean {
	if (isNeverCachedPath(pathname)) return false;
	const lower = pathname.toLowerCase();
	if (lower.endsWith('/.ds_store') || lower.endsWith('.map')) return false;
	if (lower.startsWith('/help/') || lower.startsWith('/classroom/')) return false;
	return true;
}

/**
 * Builds the install-time precache list: the app shell root first, then the build
 * output (minus source maps and legacy .woff fonts) and static files, de-duplicated,
 * with anything unsafe to cache removed.
 */
export function buildPrecacheList(build: readonly string[], files: readonly string[]): string[] {
	const out = new Set<string>(['/']);
	// Every font ships as woff2 and woff; browsers that run a service worker all use
	// woff2, so the woff duplicates stay out of the install download.
	for (const path of build) {
		if (isNeverCachedPath(path) || path.endsWith('.map') || path.endsWith('.woff')) continue;
		out.add(path);
	}
	for (const path of files) if (shouldPrecacheFile(path)) out.add(path);
	return [...out];
}

/**
 * Finds `/_app/bootstrap.<hash>.js` script tags in the shell HTML. These are created
 * after `vite build` by `scripts/externalize-bootstrap.mjs`, so SvelteKit's `build`
 * list doesn't contain them; the install step reads them out of the cached `/`.
 */
export function extractBootstrapScripts(html: string): string[] {
	const found = new Set<string>();
	for (const match of html.matchAll(BOOTSTRAP_SCRIPT_RE)) found.add(match[1]);
	return [...found];
}
