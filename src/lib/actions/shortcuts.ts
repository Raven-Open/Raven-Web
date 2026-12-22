export type ShortcutAction =
	| { type: 'focus-search' }
	| { type: 'sync' }
	| { type: 'toggle-help' }
	| { type: 'navigate'; path: string };

export interface ShortcutTargetLike {
	tagName?: string;
	isContentEditable?: boolean;
	getAttribute?: (name: string) => string | null;
	closest?: (selector: string) => ShortcutTargetLike | null;
}

export interface ShortcutKeyEvent {
	key: string;
	ctrlKey?: boolean;
	metaKey?: boolean;
	altKey?: boolean;
	shiftKey?: boolean;
	repeat?: boolean;
	defaultPrevented?: boolean;
	target?: ShortcutTargetLike | EventTarget | null;
}

export interface ShortcutControllerOptions {
	now?: () => number;
	chordTimeoutMs?: number;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

const G_CHORD_ROUTES: Record<string, string> = {
	t: '/home',
	c: '/classes',
	d: '/classes/due',
	f: '/flextime',
	a: '/attendance',
	m: '/me',
	s: '/settings'
};

/** Returns true when the event target is an editable form control or contenteditable region. */
export function isEditableTarget(target: ShortcutTargetLike | EventTarget | null | undefined): boolean {
	if (!target || typeof target !== 'object') return false;
	const el = target as ShortcutTargetLike;
	const tag = el.tagName?.toUpperCase();
	if (tag && EDITABLE_TAGS.has(tag)) return true;
	if (el.isContentEditable === true) return true;
	const ce = el.getAttribute?.('contenteditable');
	if (ce === 'true' || ce === '') return true;
	const ancestor = el.closest?.('[contenteditable]');
	if (ancestor && ancestor !== el) {
		const ancestorCe = ancestor.getAttribute?.('contenteditable');
		if (ancestorCe !== 'false') return true;
	}
	return false;
}

/** Returns true when Ctrl, Meta, or Alt is held so browser shortcuts are never intercepted. */
export function hasBrowserModifier(event: Pick<ShortcutKeyEvent, 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
	return Boolean(event.ctrlKey || event.metaKey || event.altKey);
}

/**
 * Stateful keyboard shortcut engine supporting single-key shortcuts and two-key `g` chords.
 * Never intercepts `Escape` so modals, popovers, and menus handle their own dismissal.
 */
export class ShortcutController {
	private readonly now: () => number;
	private readonly chordTimeoutMs: number;
	private pendingGAt: number | null = null;

	constructor(options: ShortcutControllerOptions = {}) {
		this.now = options.now ?? (() => Date.now());
		this.chordTimeoutMs = options.chordTimeoutMs ?? 1000;
	}

	reset(): void {
		this.pendingGAt = null;
	}

	handleKeydown(event: ShortcutKeyEvent): ShortcutAction | null {
		if (event.defaultPrevented) return null;
		if (event.repeat) return null;
		if (event.key === 'Escape') {
			this.pendingGAt = null;
			return null;
		}
		if (hasBrowserModifier(event)) return null;
		if (isEditableTarget(event.target)) return null;

		const currentTime = this.now();

		if (this.pendingGAt !== null) {
			const elapsed = currentTime - this.pendingGAt;
			this.pendingGAt = null;
			if (elapsed <= this.chordTimeoutMs) {
				const route = G_CHORD_ROUTES[event.key.toLowerCase()];
				return route ? { type: 'navigate', path: route } : null;
			}
		}

		if (event.key === '/') {
			return { type: 'focus-search' };
		}
		if (event.key === '?') {
			return { type: 'toggle-help' };
		}
		if (event.key === 's') {
			return { type: 'sync' };
		}
		if (event.key === 'g') {
			this.pendingGAt = currentTime;
			return null;
		}

		return null;
	}
}
