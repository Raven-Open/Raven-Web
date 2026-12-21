/**
 * The undo toast, as pure logic (no Svelte, no DOM) so `node --test` can run it.
 *
 * Rules (DESIGN.md §9, CHANGES.md #10):
 * - Low-stakes confirmations only ("Hidden."), never an error the student has to act on.
 *   Failures show as an inline note next to the thing that failed.
 * - One toast at a time and at most one action, Undo (except single-item Ignore when a mined
 *   pattern matches, which offers both `Ignore similar` and `Undo`). A new toast replaces the old one.
 * - Lasts about 6 s (clamped to 4–8 s). Hovering or focusing it holds the clock.
 *
 * Reversible actions use one of two patterns:
 *
 * 1. **Apply now, reverse on Undo.** The change is already saved (or cheap to save again), so
 *    `onUndo` puts it back. Used for hiding and showing a class.
 * 2. **Delayed commit.** When the server action can't be taken back (dismissing Next steps is
 *    permanent outside dev accounts), the UI changes at once but nothing is sent yet:
 *    `onUndo` cancels the pending send, and `onExpire` sends it. `onExpire` runs when the toast
 *    ends any way except Undo: it times out, is dismissed, is replaced by another toast, or the
 *    page is leaving (`flush`). That makes Undo real. If the send fails, the caller rolls the
 *    UI back and shows its inline note.
 */

/** DESIGN.md §9: 4–8 s; CHANGES.md #10: about 6 s. */
export const TOAST_DEFAULT_MS = 6000;
export const TOAST_MIN_MS = 4000;
export const TOAST_MAX_MS = 8000;
/** After a hover or focus hold ends, at least this much of the toast is left. */
export const TOAST_RESUME_MIN_MS = 2000;

export interface ToastOptions {
	/** Plain, deadpan, one term per concept: "Hidden.", "Shown.", "Dismissed.". */
	message: string;
	/** The primary action's label. Without `onUndo` there is no Undo action. */
	undoLabel?: string;
	/** Puts the change back. Runs at most once, after the toast has already closed. */
	onUndo?: () => void | Promise<void>;
	/** Optional secondary action label (used for `Ignore similar` alongside `Undo`). Without `onSecondary` there is no secondary action. */
	secondaryLabel?: string;
	/** Runs at most once when the secondary action is pressed, after the toast has already closed. */
	onSecondary?: () => void | Promise<void>;
	/** Runs once when the toast ends without Undo or secondary action (timeout, dismiss, replaced, flush). */
	onExpire?: () => void | Promise<void>;
	/** Clamped to 4–8 s. */
	durationMs?: number;
}

/** What the component renders. */
export interface ToastState {
	/** Changes for every toast, so a replacement re-enters instead of just swapping text. */
	id: number;
	message: string;
	/** `null` when there is no Undo action. */
	undoLabel: string | null;
	/** `null` when there is no secondary action. */
	secondaryLabel: string | null;
	/** True while hover or focus holds the clock. */
	held: boolean;
}

export interface ToastTimers {
	setTimeout(fn: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
	now(): number;
}

const realTimers: ToastTimers = {
	setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
	clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
	now: () => Date.now()
};

export function clampToastDuration(ms: number | undefined): number {
	if (ms === undefined || !Number.isFinite(ms)) return TOAST_DEFAULT_MS;
	return Math.min(TOAST_MAX_MS, Math.max(TOAST_MIN_MS, ms));
}

interface Active {
	state: ToastState;
	opts: ToastOptions;
	handle: unknown;
	/** Time left on the clock; only meaningful while held. */
	remaining: number;
	/** When the running timer started. */
	startedAt: number;
	holds: Set<string>;
}

export class ToastController {
	#active: Active | null = null;
	#nextId = 1;
	readonly #onChange: (state: ToastState | null) => void;
	readonly #timers: ToastTimers;

	constructor(onChange: (state: ToastState | null) => void, timers: ToastTimers = realTimers) {
		this.#onChange = onChange;
		this.#timers = timers;
	}

	get current(): ToastState | null {
		return this.#active?.state ?? null;
	}

	/** Shows a toast. The one before it, if any, ends without Undo, which cancels its timer. */
	show(opts: ToastOptions): number {
		this.#end('expire');
		const id = this.#nextId++;
		const duration = clampToastDuration(opts.durationMs);
		const hasAction = typeof opts.onUndo === 'function';
		const hasSecondary = typeof opts.onSecondary === 'function';
		const active: Active = {
			state: {
				id,
				message: opts.message,
				undoLabel: hasAction ? opts.undoLabel?.trim() || 'Undo' : null,
				secondaryLabel: hasSecondary ? opts.secondaryLabel?.trim() || null : null,
				held: false
			},
			opts,
			handle: null,
			remaining: duration,
			startedAt: this.#timers.now(),
			holds: new Set()
		};
		this.#active = active;
		this.#arm(active, duration);
		this.#onChange(active.state);
		return id;
	}

	/** The student pressed Undo. A second press, or one after the toast ended, does nothing. */
	undo(): void {
		this.#end('undo');
	}

	/** The student pressed the secondary action (e.g. `Ignore similar`). Runs at most once. */
	secondary(): void {
		this.#end('secondary');
	}

	/**
	 * Closes the toast without Undo (it counts as expired). With an `id`, only that toast: a caller
	 * whose action failed can take down its own "Hidden." without touching whatever replaced it.
	 */
	dismiss(id?: number): void {
		if (id !== undefined && this.#active?.state.id !== id) return;
		this.#end('expire');
	}

	/** The page is leaving: end the toast now, without Undo, so a delayed commit still goes out. */
	flush(): void {
		this.#end('expire');
	}

	/**
	 * Drops the toast and its timer without running `onUndo` or `onExpire`. For a session that is
	 * ending (logout, 401, account switch): a delayed commit must not fire under the wrong session.
	 */
	cancel(): void {
		const active = this.#active;
		if (!active) return;
		this.#active = null;
		this.#timers.clearTimeout(active.handle);
		this.#onChange(null);
	}

	/**
	 * Holds the clock while the student hovers or focuses the toast. `key` keeps hover and focus
	 * apart, so leaving one doesn't release the other.
	 */
	pause(key = 'default'): void {
		const active = this.#active;
		if (!active) return;
		const wasHeld = active.holds.size > 0;
		active.holds.add(key);
		if (wasHeld) return;
		this.#timers.clearTimeout(active.handle);
		active.handle = null;
		active.remaining = Math.max(0, active.remaining - (this.#timers.now() - active.startedAt));
		active.state = { ...active.state, held: true };
		this.#onChange(active.state);
	}

	/** Releases one hold; the clock restarts when the last is released. */
	resume(key = 'default'): void {
		const active = this.#active;
		if (!active || !active.holds.delete(key) || active.holds.size > 0) return;
		this.#arm(active, Math.max(active.remaining, TOAST_RESUME_MIN_MS));
		active.state = { ...active.state, held: false };
		this.#onChange(active.state);
	}

	#arm(active: Active, ms: number): void {
		active.startedAt = this.#timers.now();
		active.remaining = ms;
		active.handle = this.#timers.setTimeout(() => {
			if (this.#active === active) this.#end('expire');
		}, ms);
	}

	#end(reason: 'undo' | 'secondary' | 'expire'): void {
		const active = this.#active;
		if (!active) return;
		// Clear first, so a callback that shows another toast or presses Undo again can't re-enter.
		this.#active = null;
		this.#timers.clearTimeout(active.handle);
		this.#onChange(null);
		const callback =
			reason === 'undo'
				? active.opts.onUndo
				: reason === 'secondary'
					? active.opts.onSecondary
					: active.opts.onExpire;
		if (!callback) return;
		try {
			const result = callback();
			// A rejected promise is the caller's to handle; it must not become an unhandled rejection.
			if (result && typeof (result as Promise<void>).catch === 'function') {
				(result as Promise<void>).catch(() => {});
			}
		} catch {
			// Same: the caller shows its own inline note.
		}
	}
}
