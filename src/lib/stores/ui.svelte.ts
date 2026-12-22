/** Shell-level UI state: the sidebar, app-wide modals, breadcrumbs, the undo toast and PWA install. */

import { recordFunnelEvent } from '$lib/api/funnel';
import { ToastController, type ToastOptions, type ToastState } from '$lib/ui/toast';

const SIDEBAR_KEY = 'raven-sidebar-collapsed';
const WIDTH_KEY = 'raven-sidebar-width';
const HIDE_DEV_KEY = 'raven-hide-dev-buttons';
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 360;

const STALE_TOAST_COOLDOWN_MS = 60_000;
const clampWidth = (px: number) => Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, px)));

function readWidth(): number | null {
	try {
		const px = Number(localStorage.getItem(WIDTH_KEY) || Number.NaN);
		return Number.isFinite(px) ? clampWidth(px) : null;
	} catch {
		return null;
	}
}

/** Chrome and Edge fire this when the app can be installed; it isn't in the DOM types. */
interface InstallPromptEvent extends Event {
	prompt(): Promise<void>;
}

function readFlag(key: string): boolean {
	try {
		return localStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

function isStandalone(): boolean {
	return typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
}

/** A page's own footer, shown in place of the StudentVUE and Classroom sync time. */
export interface PageFooter {
	/** Plain text, e.g. which Minga account is connected. */
	note: string;
	/**
	 * ISO time the page's data was last pulled (`null` if it hasn't been). When omitted,
	 * the footer keeps the shared StudentVUE/Classroom sync age and per-source tooltip
	 * while still using the page's `onSync` and `syncing`.
	 */
	syncedAt?: string | null;
	syncing: boolean;
	onSync: () => void;
}

/** The class grade pinned in the desktop top bar once the class page's own grade scrolls away. */
export interface PinnedGrade {
	letter: string;
	percent: string;
	/** Numeric percent (0–100+) for `@number-flow/svelte` digit spinning, or null if letter-only. */
	percentValue?: number | null;
	/** True while Hypothetical mode is active (expands to 3 decimals). */
	hypoPrecision?: boolean;
	/** True when Hypothetical mode is active and Raven's calculation differs from StudentVUE. */
	uncertain?: boolean;
	/** Tooltip / accessible explanation for `uncertain`. */
	uncertainNotice?: string | null;
	delta: string | null;
	/** Numeric delta in percentage points for live digit spinning, or null when unchanged. */
	deltaValue?: number | null;
	deltaSign: 'up' | 'down' | 'flat';
	hypothetical: boolean;
	accent: string;
	/** True while the class page's "Show grades" is on, so blurred grades show here too. */
	revealed?: boolean;
}

class UiStore {
	/** Set by the class page while its grade is off-screen; cleared otherwise. */
	pinnedGrade = $state<PinnedGrade | null>(null);
	/** Set by a page while it's open, and cleared when it's left. */
	pageFooter = $state<PageFooter | null>(null);
	sidebarCollapsed = $state(readFlag(SIDEBAR_KEY));
	/** Hides dev action buttons for dev accounts while leaving the Settings toggle visible. */
	hideDevButtons = $state(readFlag(HIDE_DEV_KEY));
	/** The width the student dragged the sidebar to; `null` sizes it to the window. */
	sidebarWidth = $state<number | null>(readWidth());
	pairOpen = $state(false);
	/** Opens the pair modal on the next app page: set once Classroom is connected in onboarding. */
	pairNext = $state(false);
	/** True while the Next steps card is on screen, so the soft notification prompt doesn't ask a second time. */
	nextStepsShown = $state(false);
	/** Last breadcrumb on pages whose title only the page itself knows (an assignment). */
	crumbLeaf = $state<string | null>(null);
	/** Active moving-title CSS `view-transition-name`, armed only on the clicked/returning item. */
	activeTitleTransition = $state<string | null>(null);
	installed = $state(isStandalone());
	installPrompt = $state<InstallPromptEvent | null>(null);
	/** The undo toast showing now, if any. `<UndoToast />` renders it. */
	toast = $state<ToastState | null>(null);

	#standaloneRecorded = false;
	#staleToastAt = new Map<string, number>();
	readonly #toasts = new ToastController((state) => {
		this.toast = state;
	});

	constructor() {
		if (typeof window === 'undefined') return;
		// Leaving the page ends the toast without Undo, so a delayed commit (Next steps) still goes out.
		window.addEventListener('pagehide', () => this.#toasts.flush());
		window.addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.installPrompt = event as InstallPromptEvent;
		});
		window.addEventListener('appinstalled', () => {
			this.installed = true;
			this.installPrompt = null;
			recordFunnelEvent('pwa_installed');
		});
		window.addEventListener('storage', (event) => {
			if (event.key === HIDE_DEV_KEY) {
				this.hideDevButtons = event.newValue === '1';
			}
		});
	}

	/**
	 * Counts an install once per launch: Safari (iOS, Mac) never fires `appinstalled`, so the first
	 * signed-in standalone launch is the signal. The server keeps one per student.
	 */
	recordStandaloneLaunch(): void {
		if (this.#standaloneRecorded || typeof window === 'undefined') return;
		const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
		if (!isStandalone() && !ios) return;
		this.#standaloneRecorded = true;
		recordFunnelEvent('pwa_installed');
	}

	/**
	 * Shows a low-stakes confirmation with an optional Undo, replacing any toast showing. Never for an
	 * error the student must act on. See `$lib/ui/toast` for `onUndo` and `onExpire` (delayed commit).
	 */
	showToast(options: ToastOptions): number {
		return this.#toasts.show(options);
	}

	/**
	 * Shows a stale-data notice without overwriting an active Undo toast, and suppresses repeat
	 * messages within a 60 s cooldown.
	 */
	showStaleToast(message: string): void {
		if (this.toast?.undoLabel || this.toast?.secondaryLabel) return;
		const now = Date.now();
		if (now - (this.#staleToastAt.get(message) ?? 0) < STALE_TOAST_COOLDOWN_MS) return;
		this.#staleToastAt.set(message, now);
		this.showToast({ message });
	}

	/** Closes the toast without Undo; with an `id` (from `showToast`), only if that toast is still showing. */
	dismissToast(id?: number): void {
		this.#toasts.dismiss(id);
	}

	/** Drops the toast and its timer without running `onExpire` or `onUndo` (logout, 401, account switch). */
	clearToastWithoutCommit(): void {
		this.#staleToastAt.clear();
		this.#toasts.cancel();
	}

	/** The student pressed Undo: closes the toast and runs its `onUndo` once. */
	triggerToastUndo(): void {
		this.#toasts.undo();
	}

	/** The student pressed the secondary toast action (e.g. `Ignore similar`): runs `onSecondary` once. */
	triggerToastSecondary(): void {
		this.#toasts.secondary();
	}

	/** Holds the toast's clock while it's hovered or focused (`key` separates the two). */
	pauseToast(key: string): void {
		this.#toasts.pause(key);
	}

	resumeToast(key: string): void {
		this.#toasts.resume(key);
	}

	setSidebarWidth(px: number | null): void {
		this.sidebarWidth = px === null ? null : clampWidth(px);
	}

	/** Called when a resize ends, not on every pixel of the drag. */
	saveSidebarWidth(): void {
		try {
			if (this.sidebarWidth === null) localStorage.removeItem(WIDTH_KEY);
			else localStorage.setItem(WIDTH_KEY, String(this.sidebarWidth));
		} catch {
			// The width just isn't remembered.
		}
	}

	toggleSidebar(): void {
		this.sidebarCollapsed = !this.sidebarCollapsed;
		try {
			localStorage.setItem(SIDEBAR_KEY, this.sidebarCollapsed ? '1' : '0');
		} catch {
			// The choice just isn't remembered.
		}
	}

	setHideDevButtons(hidden: boolean): void {
		this.hideDevButtons = hidden;
		try {
			localStorage.setItem(HIDE_DEV_KEY, hidden ? '1' : '0');
		} catch {
			// The choice just isn't remembered.
		}
	}

	toggleHideDevButtons(): void {
		this.setHideDevButtons(!this.hideDevButtons);
	}

	armTitleTransition(name: string | null): void {
		this.activeTitleTransition = name;
	}

	clearTitleTransition(): void {
		this.activeTitleTransition = null;
	}
}

export const uiStore = new UiStore();
