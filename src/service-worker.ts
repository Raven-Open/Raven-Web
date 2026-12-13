/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Service worker for the Raven PWA shell and Web Push notifications.
// It caches the app (build output + static files) only. Student data is fetched
// directly from the API and is NEVER cached here: no cross-origin requests, no
// `/api`, no `/_app/version.json`, no non-GET requests.

import { build, files, version } from '$service-worker';
import {
	buildPrecacheList,
	extractBootstrapScripts,
	isCacheableRequest,
	sanitizeSameOriginUrl,
	shouldCachePath
} from '$lib/pwa/sw-helpers';

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE = `raven-shell-${version}`;
const ORIGIN = sw.location.origin;
// In `vite dev` the build list is empty; skip caching so dev never serves stale code.
const PRECACHE = build.length > 0 ? buildPrecacheList(build, files) : [];

async function fetchFresh(path: string): Promise<Response> {
	const response = await fetch(new Request(path, { cache: 'reload' }));
	if (!response.ok) throw new Error(`precache ${path}: ${response.status}`);
	return response;
}

async function precacheShell(): Promise<void> {
	const cache = await caches.open(CACHE);

	// The shell HTML first: its externalized bootstrap script(s) aren't in `build`.
	const shell = await fetchFresh('/');
	const html = await shell.clone().text();
	await cache.put('/', shell);

	const paths = new Set([...PRECACHE.filter((path) => path !== '/'), ...extractBootstrapScripts(html)]);
	await Promise.all(
		[...paths].map(async (path) => {
			// Hashed build output never changes: reuse it from an older shell cache.
			if (path.startsWith('/_app/immutable/')) {
				const existing = await caches.match(path);
				if (existing) return cache.put(path, existing.clone());
			}
			return cache.put(path, await fetchFresh(path));
		})
	);
}

sw.addEventListener('install', (event) => {
	if (PRECACHE.length === 0) {
		event.waitUntil(sw.skipWaiting());
		return;
	}
	// A failed precache rejects the install, so the previous worker stays in charge.
	event.waitUntil(precacheShell().then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('message', (event) => {
	const data = event.data as { type?: unknown } | null;
	if (!data || typeof data !== 'object') return;
	if (data.type === 'SKIP_WAITING') {
		void sw.skipWaiting();
	} else if (data.type === 'CLEAR_SHELL_CACHE') {
		event.waitUntil(caches.delete(CACHE));
	}
});

async function putIfOk(request: Request | string, response: Response): Promise<void> {
	if (!response.ok || response.type !== 'basic') return;
	const cache = await caches.open(CACHE);
	await cache.put(request, response);
}

sw.addEventListener('fetch', (event) => {
	if (PRECACHE.length === 0) return;
	const request = event.request;
	const url = new URL(request.url);
	if (!isCacheableRequest(request.method, url, ORIGIN)) return;

	// Navigations: every route is the same single-page shell, served cache-first so
	// launch never waits on the network and never shows a blank page offline.
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cached = await caches.match('/', { cacheName: CACHE });
				if (cached) return cached;
				const response = await fetch(request);
				if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
					const copy = response.clone();
					event.waitUntil(putIfOk('/', copy));
				}
				return response;
			})()
		);
		return;
	}

	// Everything else: only app files are answered from the shell cache; hashed
	// build output and the bootstrap script are cached on a miss.
	event.respondWith(
		(async () => {
			const cached = await caches.match(url.pathname, { cacheName: CACHE });
			if (cached) return cached;
			const response = await fetch(request);
			if (shouldCachePath(url.pathname)) {
				const copy = response.clone();
				event.waitUntil(putIfOk(url.pathname, copy));
			}
			return response;
		})()
	);
});

sw.addEventListener('push', (event) => {
	let title = 'Raven';
	let body = 'Open Raven to keep syncing';
	let url = '/';

	if (event.data) {
		try {
			const payload = event.data.json();
			if (payload && typeof payload === 'object') {
				if (typeof payload.title === 'string' && payload.title.trim()) {
					title = payload.title.trim();
				}
				if (typeof payload.body === 'string' && payload.body.trim()) {
					body = payload.body.trim();
				}
				if (typeof payload.url === 'string') {
					url = sanitizeSameOriginUrl(payload.url, ORIGIN);
				}
			}
		} catch {
			// Malformed or non-JSON push payload: fall back to safe defaults.
		}
	}

	event.waitUntil(
		sw.registration.showNotification(title, {
			body,
			icon: '/icon-192.png',
			badge: '/icon-monochrome-512.png',
			data: { url }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const rawUrl =
		event.notification.data && typeof event.notification.data.url === 'string'
			? event.notification.data.url
			: '/';
	const targetUrl = sanitizeSameOriginUrl(rawUrl, ORIGIN);

	event.waitUntil(
		sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
			for (const client of clients) {
				if (client.url.startsWith(ORIGIN) && 'focus' in client) {
					if ('navigate' in client && client.url !== targetUrl) {
						return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
					}
					return client.focus();
				}
			}
			if (sw.clients.openWindow) {
				return sw.clients.openWindow(targetUrl);
			}
		})
	);
});
