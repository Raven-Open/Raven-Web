const BASE = 'http://raven.invalid';

/** `raw` if it's a page inside Raven worth going back to, else null. Never another site. */
export function safeRedirect(raw: string | null): string | null {
	if (!raw?.startsWith('/')) return null;
	const url = new URL(raw, BASE);
	// `//host`, `/\host` and `/..//host` all end up pointing somewhere else.
	if (url.origin !== BASE || url.pathname.startsWith('//')) return null;
	if (url.pathname === '/' || url.pathname === '/login') return null;
	return url.pathname + url.search + url.hash;
}

/** The login page for a logged-out student who wanted `here`. */
export function loginPath(here: string): string {
	// Already there: keep the page it remembers.
	if (here === '/login' || here.startsWith('/login?')) return here;
	const wanted = safeRedirect(here);
	return wanted ? `/login?redirect=${encodeURIComponent(wanted)}` : '/login';
}
