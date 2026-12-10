// Service worker for the Raven PWA shell and Web Push notifications.
// Student data is fetched directly from the API and is NEVER cached here.

const SHELL_CACHE = 'raven-shell-v2';
const PRECACHE_URLS = [
	'/',
	'/manifest.webmanifest',
	'/icon.svg',
	'/icon-192.png',
	'/icon-512.png',
	'/theme-init.js'
];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL_CACHE)
			.then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key)))
			)
			.then(() => self.clients.claim())
	);
});

self.addEventListener('message', (event) => {
	if (!event.data || typeof event.data !== 'object') return;
	if (event.data.type === 'SKIP_WAITING') {
		self.skipWaiting();
	} else if (event.data.type === 'CLEAR_SHELL_CACHE') {
		event.waitUntil(
			caches.open(SHELL_CACHE).then((cache) => cache.delete('/').catch(() => {}))
		);
	}
});

self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') {
		return;
	}

	const url = new URL(event.request.url);

	// Never cache cross-origin requests or any /api/ endpoint.
	if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) {
		return;
	}

	// Navigation requests: network-first, falling back to cached app shell when offline.
	if (event.request.mode === 'navigate') {
		event.respondWith(
			fetch(event.request).catch(() => caches.match('/'))
		);
		return;
	}

	// Content-hashed immutable assets: cache-first, populating the shell cache on miss.
	if (url.pathname.startsWith('/_app/immutable/')) {
		event.respondWith(
			caches.match(event.request).then((cached) => {
				if (cached) {
					return cached;
				}
				return fetch(event.request).then((response) => {
					if (response && response.ok && response.type === 'basic') {
						const copy = response.clone();
						caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
					}
					return response;
				});
			})
		);
		return;
	}

	// Other same-origin static files: network-first with cache fallback (never cache version.json).
	event.respondWith(
		fetch(event.request)
			.then((response) => {
				if (
					response &&
					response.ok &&
					response.type === 'basic' &&
					url.pathname !== '/_app/version.json'
				) {
					const copy = response.clone();
					caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
				}
				return response;
			})
			.catch(() => caches.match(event.request))
	);
});

/**
 * Sanitizes a notification target URL to a same-origin URL string, rejecting
 * backslashes, ASCII control characters, and cross-origin URLs.
 * @param {unknown} rawUrl
 * @returns {string}
 */
function sanitizeSameOriginUrl(rawUrl) {
	const fallback = self.location.origin + '/';
	if (typeof rawUrl !== 'string') {
		return fallback;
	}
	if (rawUrl.includes('\\') || /[\x00-\x1f\x7f]/.test(rawUrl)) {
		return fallback;
	}
	try {
		const parsed = new URL(rawUrl, self.location.origin);
		if (parsed.origin !== self.location.origin) {
			return fallback;
		}
		return parsed.href;
	} catch {
		return fallback;
	}
}

self.addEventListener('push', (event) => {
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
					url = sanitizeSameOriginUrl(payload.url);
				}
			}
		} catch {
			// Malformed or non-JSON push payload: fall back to safe defaults.
		}
	}

	event.waitUntil(
		self.registration.showNotification(title, {
			body,
			icon: '/icon-192.png',
			badge: '/icon-192.png',
			data: { url }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const rawUrl =
		event.notification.data && typeof event.notification.data.url === 'string'
			? event.notification.data.url
			: '/';
	const targetUrl = sanitizeSameOriginUrl(rawUrl);

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
			for (const client of clients) {
				if (client.url.startsWith(self.location.origin) && 'focus' in client) {
					if ('navigate' in client && client.url !== targetUrl) {
						return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
					}
					return client.focus();
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(targetUrl);
			}
		})
	);
});
