/**
 * Helpers for JS-driven Svelte transitions/animations that respect
 * `prefers-reduced-motion: reduce`.
 */

export function prefersReducedMotion(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return false;
	}
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function flipDuration(ms = 220): number {
	return prefersReducedMotion() ? 0 : ms;
}

export function fadeDuration(ms = 160): number {
	return ms;
}
